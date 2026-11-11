import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { notFound } from '../utils/httpError.js';
import { resolveOutbound } from './retailerIntegrations/index.js';

// Sub ID sent with each converted link: "fw" + the click id. Short and alphanumeric, because Cuelinks documents no
// length or character limits for subid. Transactions return it as sub_id, which matchClickIdFromSubId() reads back.
export const subIdForClick = (clickId) => `fw${clickId}`;

export function matchClickIdFromSubId(subId) {
  const match = /^fw(\d{1,19})$/.exec(String(subId ?? ''));
  return match ? Number(match[1]) : null;
}

// A plain SHA-256 of an IPv4 address can be reversed by hashing all 2^32 addresses. A keyed HMAC cannot,
// without the server secret. The key is derived from JWT_SECRET with a fixed label, so no new setting is needed
// and the session-signing key itself is never used directly for another purpose.
const IP_HASH_KEY = crypto.createHash('sha256').update(`findwiseo:click-ip-hash:${env.auth.jwtSecret}`).digest();

export function hashIp(ip) {
  return ip ? crypto.createHmac('sha256', IP_HASH_KEY).update(String(ip)).digest('hex') : null;
}

// Records an outbound click and returns the URL to redirect to.
// Affiliate links are applied only by an approved retailer adapter; otherwise the plain retailer product URL is used.
export async function recordOfferClick({ offerId, userId, ip, userAgent }) {
  const rows = await query(
    `SELECT o.id, o.product_url, r.slug AS retailer_slug
     FROM product_offers o
     JOIN retailers r ON r.id = o.retailer_id
     WHERE o.id = ? AND r.is_active = 1 LIMIT 1`,
    [offerId],
  );
  const offer = rows[0];
  if (!offer) throw notFound('Offer not found');

  const ipHash = hashIp(ip);
  // The click is stored first, so its id can travel with the affiliate link as the sub ID.
  const inserted = await query(
    'INSERT INTO affiliate_clicks (user_id, offer_id, ip_hash, user_agent) VALUES (?, ?, ?, ?)',
    [userId ?? null, offerId, ipHash, userAgent ? userAgent.slice(0, 300) : null],
  );
  const clickId = Number(inserted.insertId);
  const subId = subIdForClick(clickId);

  const outbound = await resolveOutbound({
    retailerSlug: offer.retailer_slug,
    productUrl: offer.product_url,
    context: { subId },
  });

  if (outbound.network) {
    await query(
      'UPDATE affiliate_clicks SET network = ?, affiliated = ?, network_campaign_id = ?, sub_id = ? WHERE id = ?',
      [outbound.network, outbound.affiliated === null ? null : outbound.affiliated ? 1 : 0, outbound.campaignId, subId, clickId],
    );
  }

  return outbound.url;
}
