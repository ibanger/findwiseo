// Synchronises Cuelinks campaigns, offers (coupons and deals) and transactions into MySQL (migration 003).
// Field names follow the Cuelinks Publisher API v3 documentation. Nothing here creates data Cuelinks did not send.
import { query as defaultQuery } from '../../db/pool.js';
import { env } from '../../config/env.js';
import { moneyToMinorUnits } from '../retailerIntegrations/cuelinksClient.js';
import { matchClickIdFromSubId } from '../clickService.js';
import { parseHttpUrl } from '../../importers/catalogueRules.js';

const NETWORK = 'cuelinks';
// Documented on GET /campaigns: "country_id ... India = 252". No other country id is documented, so none is guessed.
const CUELINKS_COUNTRY_IDS = { IN: 252 };
export const TRANSACTION_STATUSES = ['pending', 'validated', 'payable', 'invoice_raised', 'paid', 'rejected'];
const STATE_TRANSACTIONS_CURSOR = 'cuelinks.transactions.updated_since';

const truncate = (value, max) => (value === null || value === undefined ? null : String(value).slice(0, max));
const toBool = (value) => (value === true ? 1 : value === false ? 0 : null);
const toDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? withinTimestampRange(d) : null;
};
const isDateOnly = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

// "www.Example.com", "https://www.example.com/x" -> "example.com"
export function normaliseDomain(value) {
  if (!value) return null;
  let host = String(value).trim().toLowerCase();
  try {
    if (/^https?:\/\//.test(host)) host = new URL(host).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\/.*$/, '').replace(/^www\./, '');
  return host || null;
}

// Offer dates are calendar dates (YYYY-MM-DD) with no time zone in the API. Cuelinks is an Indian network, so they are
// read as Indian Standard Time: an offer ending on 2026-11-30 stays visible until 23:59:59 IST that day.
// This is a display rule, documented in docs/CUELINKS.md.
export function istStartOfDay(date) {
  return isDateOnly(date) ? new Date(`${date}T00:00:00+05:30`) : null;
}
export function istEndOfDay(date) {
  return isDateOnly(date) ? new Date(`${date}T23:59:59+05:30`) : null;
}

// MySQL TIMESTAMP holds 1970-01-01 00:00:01 to 2038-01-19 03:14:07 UTC. A date outside that range (for example a
// far-future end date used to mean "no expiry") is stored as NULL, which the Deals query treats as "no limit".
const TIMESTAMP_MIN = Date.UTC(1970, 0, 1, 0, 0, 1);
const TIMESTAMP_MAX = Date.UTC(2038, 0, 19, 3, 14, 7);
export function withinTimestampRange(value) {
  if (!(value instanceof Date)) return null;
  const t = value.getTime();
  return t >= TIMESTAMP_MIN && t <= TIMESTAMP_MAX ? value : null;
}

export async function getState(name, run = defaultQuery) {
  const rows = await run('SELECT value FROM integration_state WHERE name = ?', [name]);
  return rows[0]?.value ?? null;
}

export async function setState(name, value, run = defaultQuery) {
  await run(
    'INSERT INTO integration_state (name, value) VALUES (?, ?) AS new ON DUPLICATE KEY UPDATE value = new.value',
    [name, String(value)],
  );
}

// ---------- Campaigns ----------

export async function syncCampaigns({ client, run = defaultQuery, country = env.market.country } = {}) {
  const countryId = CUELINKS_COUNTRY_IDS[country];
  const campaigns = await client.listCampaigns(countryId ? { country_id: countryId } : {});

  const retailers = await run('SELECT id, website_url FROM retailers');
  const retailerByDomain = new Map();
  for (const r of retailers) {
    const d = normaliseDomain(r.website_url);
    if (d && !retailerByDomain.has(d)) retailerByDomain.set(d, Number(r.id));
  }

  const counts = { received: campaigns.length, upserted: 0, matchedToRetailer: 0, skipped: 0 };
  for (const c of campaigns) {
    const externalId = Number(c.id);
    if (!Number.isInteger(externalId) || externalId <= 0 || !c.name) {
      counts.skipped += 1;
      continue;
    }
    const domain = normaliseDomain(c.domain || c.url);
    const retailerId = domain ? retailerByDomain.get(domain) ?? null : null;
    if (retailerId) counts.matchedToRetailer += 1;
    await run(
      `INSERT INTO affiliate_campaigns
         (network, external_id, name, domain, url, campaign_type, access_status, payout_type, payout, payout_currency,
          deeplink_allowed, sub_ids_allowed, cookie_duration, retailer_id, network_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) AS new
       ON DUPLICATE KEY UPDATE
         name = new.name, domain = new.domain, url = new.url, campaign_type = new.campaign_type,
         access_status = new.access_status, payout_type = new.payout_type, payout = new.payout,
         payout_currency = new.payout_currency, deeplink_allowed = new.deeplink_allowed,
         sub_ids_allowed = new.sub_ids_allowed, cookie_duration = new.cookie_duration,
         retailer_id = COALESCE(new.retailer_id, affiliate_campaigns.retailer_id),
         network_updated_at = new.network_updated_at`,
      [
        NETWORK, externalId, truncate(c.name, 255), truncate(domain, 255), truncate(parseHttpUrl(c.url), 1000),
        truncate(c.campaign_type, 40), truncate(c.access_status, 20), truncate(c.payout_type, 40),
        truncate(c.payout, 40), truncate(c.payout_currency, 3), toBool(c.deeplink_allowed), toBool(c.sub_ids_allowed),
        truncate(c.cookie_duration, 40), retailerId, toDate(c.updated_at),
      ],
    );
    counts.upserted += 1;
  }
  return counts;
}

// ---------- Offers -> coupons ----------

// Finds the retailer for a synced campaign, creating it from the campaign's own name and URL when needed.
async function retailerForCampaign(campaign, run) {
  if (campaign.retailer_id) return Number(campaign.retailer_id);
  const website = parseHttpUrl(campaign.url) || (campaign.domain ? parseHttpUrl(`https://${campaign.domain}/`) : null);
  if (!website) return null;
  const domain = normaliseDomain(website);

  const existing = (await run('SELECT id, website_url FROM retailers')).find((r) => normaliseDomain(r.website_url) === domain);
  let retailerId = existing ? Number(existing.id) : null;
  if (!retailerId) {
    const base = (domain || '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || `cuelinks-${campaign.external_id}`;
    const taken = await run('SELECT id FROM retailers WHERE slug = ? LIMIT 1', [base]);
    const slug = taken[0] ? `${base}-cl${campaign.external_id}` : base;
    const inserted = await run('INSERT INTO retailers (slug, name, website_url, is_active) VALUES (?, ?, ?, 1)', [slug, truncate(campaign.name, 160), website]);
    retailerId = Number(inserted.insertId);
  }
  await run('UPDATE affiliate_campaigns SET retailer_id = ? WHERE id = ?', [retailerId, campaign.id]);
  return retailerId;
}

export async function syncOffers({ client, run = defaultQuery } = {}) {
  const [{ startedAt }] = await run('SELECT NOW() AS startedAt');
  const offers = await client.listOffers({});
  const counts = { received: offers.length, upserted: 0, skippedUnknownCampaign: 0, skippedInvalid: 0, deactivated: 0 };

  const campaigns = await run('SELECT id, external_id, name, domain, url, retailer_id FROM affiliate_campaigns WHERE network = ?', [NETWORK]);
  const campaignByExternal = new Map(campaigns.map((c) => [Number(c.external_id), c]));

  for (const o of offers) {
    const externalId = o.id === undefined || o.id === null ? '' : String(o.id);
    const title = typeof o.title === 'string' ? o.title.trim() : '';
    if (!externalId || !title) {
      counts.skippedInvalid += 1;
      continue;
    }
    const campaign = campaignByExternal.get(Number(o.campaign_id));
    if (!campaign) {
      // Run syncCampaigns first; an offer is only shown against a known merchant.
      counts.skippedUnknownCampaign += 1;
      continue;
    }
    const retailerId = await retailerForCampaign(campaign, run);
    if (!retailerId) {
      counts.skippedInvalid += 1;
      continue;
    }
    campaign.retailer_id = retailerId;
    const trackingUrl = typeof o.tracking_url === 'string' && /^https:\/\//i.test(o.tracking_url) ? o.tracking_url : null;
    await run(
      `INSERT INTO coupons
         (retailer_id, code, description, discount_text, starts_at, expires_at, is_active,
          source, external_id, offer_type, tracking_url, last_synced_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, NOW()) AS new
       ON DUPLICATE KEY UPDATE
         verification_status = IF(coupons.verification_status = 'verified'
           AND NOT (coupons.code <=> new.code AND coupons.description <=> new.description
                    AND coupons.starts_at <=> new.starts_at AND coupons.expires_at <=> new.expires_at),
           'unverified', coupons.verification_status),
         retailer_id = new.retailer_id, code = new.code, description = new.description,
         discount_text = new.discount_text, starts_at = new.starts_at, expires_at = new.expires_at, is_active = 1,
         offer_type = new.offer_type, tracking_url = new.tracking_url, last_synced_at = new.last_synced_at`,
      [
        retailerId, truncate(o.coupon_code || null, 80), truncate(o.description || title, 500), truncate(title, 160),
        withinTimestampRange(istStartOfDay(o.start_date)), withinTimestampRange(istEndOfDay(o.end_date)), NETWORK, truncate(externalId, 64),
        truncate(o.offer_type, 20), truncate(trackingUrl, 1000),
      ],
    );
    counts.upserted += 1;
  }

  // Offers Cuelinks no longer lists are switched off, not deleted. Compared by id, not by time: TIMESTAMP has
  // one-second precision, so two syncs in the same second would otherwise look identical.
  // An empty listing is treated as a fault, not as "every offer ended", so it never switches everything off.
  if (offers.length === 0) {
    counts.deactivationSkipped = 'Cuelinks returned no offers; existing offers were left as they are';
    return counts;
  }
  const listed = new Set(offers.map((o) => String(o.id)));
  const active = await run('SELECT id, external_id FROM coupons WHERE source = ? AND is_active = 1', [NETWORK]);
  const gone = active.filter((c) => !listed.has(String(c.external_id))).map((c) => Number(c.id));
  for (let i = 0; i < gone.length; i += 500) {
    const batch = gone.slice(i, i + 500);
    const result = await run(`UPDATE coupons SET is_active = 0 WHERE id IN (${batch.map(() => '?').join(',')})`, batch);
    counts.deactivated += Number(result.affectedRows || 0);
  }
  counts.syncStartedAt = startedAt;
  return counts;
}

// ---------- Transactions ----------

async function clickIdIfRecorded(subId, run) {
  const clickId = matchClickIdFromSubId(subId);
  if (!clickId) return null;
  const rows = await run('SELECT id FROM affiliate_clicks WHERE id = ? AND sub_id = ? LIMIT 1', [clickId, subId]);
  return rows[0] ? clickId : null;
}

// since: "YYYY-MM-DD" for a backfill from that date to today. Without it, the stored updated_since cursor is used;
// on the very first run, the API default (the last 7 days) applies.
export async function syncTransactions({ client, run = defaultQuery, since = null } = {}) {
  let params = {};
  if (since) {
    if (!isDateOnly(since)) throw new Error('since must be a date in YYYY-MM-DD form');
    params = { start_date: since, end_date: new Date().toISOString().slice(0, 10) };
  } else {
    const cursor = await getState(STATE_TRANSACTIONS_CURSOR, run);
    if (cursor) params = { updated_since: cursor };
  }
  params.sort = 'updated_at';
  params.order = 'asc';

  const transactions = await client.listTransactions(params);
  const counts = { received: transactions.length, upserted: 0, matchedToClick: 0, skipped: 0 };
  let maxUpdated = null;

  for (const t of transactions) {
    const externalId = Number(t.id);
    const status = typeof t.status === 'string' ? t.status.toLowerCase() : '';
    if (!Number.isInteger(externalId) || externalId <= 0 || !status) {
      counts.skipped += 1;
      continue;
    }
    const clickId = await clickIdIfRecorded(t.sub_id, run);
    if (clickId) counts.matchedToClick += 1;
    const updatedAt = toDate(t.updated_at);
    if (updatedAt && (!maxUpdated || updatedAt > maxUpdated)) maxUpdated = updatedAt;
    await run(
      `INSERT INTO affiliate_transactions
         (network, external_id, network_campaign_id, campaign_name, campaign_type, status, sale_amount_cents,
          commission_cents, currency, transaction_date, sub_id, click_id, received_via, network_created_at, network_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'api', ?, ?) AS new
       ON DUPLICATE KEY UPDATE
         network_campaign_id = new.network_campaign_id, campaign_name = new.campaign_name,
         campaign_type = new.campaign_type, status = new.status, sale_amount_cents = new.sale_amount_cents,
         commission_cents = new.commission_cents, currency = new.currency, transaction_date = new.transaction_date,
         sub_id = new.sub_id, click_id = COALESCE(new.click_id, affiliate_transactions.click_id),
         received_via = 'api', network_created_at = new.network_created_at, network_updated_at = new.network_updated_at`,
      [
        NETWORK, externalId, Number(t.campaign_id) || null, truncate(t.campaign_name, 255), truncate(t.campaign_type, 40),
        truncate(status, 20), moneyToMinorUnits(t.sale_amount), moneyToMinorUnits(t.user_commission),
        truncate(t.currency, 3), isDateOnly(t.transaction_date) ? t.transaction_date : null, truncate(t.sub_id, 255),
        clickId, toDate(t.created_at), updatedAt,
      ],
    );
    counts.upserted += 1;
  }

  if (maxUpdated) await setState(STATE_TRANSACTIONS_CURSOR, maxUpdated.toISOString(), run);
  return counts;
}

// ---------- Postbacks (webhooks) ----------

// Records a Cuelinks "Transaction Update" postback. Parameter names are the documented macro names, which the
// publisher maps in the Cuelinks dashboard: transaction_id, campaign_id, campaign_name, status, sale_amount,
// user_commission, currency, aff_sub, transaction_date. Delivery order is not guaranteed, so a postback never
// overwrites a newer API record; the next API sync reconciles every field.
export async function recordTransactionPostback(params, run = defaultQuery) {
  const externalId = Number(params.transaction_id);
  const status = typeof params.status === 'string' ? params.status.trim().toLowerCase() : '';
  if (!Number.isInteger(externalId) || externalId <= 0) return { ok: false, reason: 'transaction_id is missing or invalid' };
  if (!TRANSACTION_STATUSES.includes(status)) return { ok: false, reason: 'status is missing or not a documented value' };

  const subId = params.aff_sub ? String(params.aff_sub) : null;
  const clickId = await clickIdIfRecorded(subId, run);
  await run(
    `INSERT INTO affiliate_transactions
       (network, external_id, network_campaign_id, campaign_name, status, sale_amount_cents, commission_cents,
        currency, transaction_date, sub_id, click_id, received_via)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'postback') AS new
     ON DUPLICATE KEY UPDATE
       status = IF(affiliate_transactions.received_via = 'api', affiliate_transactions.status, new.status),
       sale_amount_cents = COALESCE(affiliate_transactions.sale_amount_cents, new.sale_amount_cents),
       commission_cents = IF(affiliate_transactions.received_via = 'api', affiliate_transactions.commission_cents, COALESCE(new.commission_cents, affiliate_transactions.commission_cents)),
       click_id = COALESCE(affiliate_transactions.click_id, new.click_id)`,
    [
      NETWORK, externalId, Number(params.campaign_id) || null, truncate(params.campaign_name, 255), status,
      moneyToMinorUnits(params.sale_amount), moneyToMinorUnits(params.user_commission), truncate(params.currency, 3),
      isDateOnly(params.transaction_date) ? params.transaction_date : null, truncate(subId, 255), clickId,
    ],
  );
  return { ok: true, externalId, clickId };
}

// ---------- Reporting ----------

export async function affiliateReport({ days = 30, run = defaultQuery } = {}) {
  const [clicks] = await run(
    `SELECT COUNT(*) AS total, SUM(affiliated = 1) AS affiliated, SUM(network IS NULL) AS plain
     FROM affiliate_clicks WHERE clicked_at >= NOW() - INTERVAL ? DAY`,
    [days],
  );
  const transactions = await run(
    `SELECT status, currency, COUNT(*) AS n, SUM(sale_amount_cents) AS sales, SUM(commission_cents) AS commission,
            SUM(click_id IS NOT NULL) AS matched
     FROM affiliate_transactions WHERE network = ? AND (transaction_date IS NULL OR transaction_date >= CURDATE() - INTERVAL ? DAY)
     GROUP BY status, currency ORDER BY status`,
    [NETWORK, days],
  );
  return {
    days,
    clicks: { total: Number(clicks.total || 0), affiliated: Number(clicks.affiliated || 0), plain: Number(clicks.plain || 0) },
    transactions: transactions.map((t) => ({
      status: t.status,
      currency: t.currency,
      count: Number(t.n),
      saleAmountCents: t.sales === null ? null : Number(t.sales),
      commissionCents: t.commission === null ? null : Number(t.commission),
      matchedToClick: Number(t.matched || 0),
    })),
  };
}
