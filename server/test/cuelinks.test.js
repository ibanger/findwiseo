// Phase 3: Cuelinks Publisher API v3 client and link adapter.
// The network is replaced by a local test double that answers with the response shapes documented at
// https://developers.cuelinks.com/docs (TEST-ONLY values). No real API call is made and no real key is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// The adapter reads its key from config at import time, so set a test-only key first.
process.env.CUELINKS_API_KEY = 'test-only-key-not-a-real-cuelinks-key';
const { createCuelinksClient, CuelinksError, moneyToMinorUnits, CUELINKS_BASE_URL } = await import('../src/services/retailerIntegrations/cuelinksClient.js');
const { default: cuelinks, setCuelinksClientForTests } = await import('../src/services/retailerIntegrations/cuelinks.js');
const { resolveOutbound } = await import('../src/services/retailerIntegrations/index.js');
const { subIdForClick, matchClickIdFromSubId } = await import('../src/services/clickService.js');
const { normaliseDomain, istEndOfDay, istStartOfDay } = await import('../src/services/affiliate/cuelinksSync.js');

const KEY = process.env.CUELINKS_API_KEY;

// Test double for fetch. `routes` maps "METHOD /path" to a function returning { status, body }.
function fakeCuelinks(routes) {
  const calls = [];
  const impl = async (url, init) => {
    const u = new URL(url);
    const key = `${init.method} ${u.pathname.replace('/pub_api/v3', '')}`;
    calls.push({ url: u, init, body: init.body ? JSON.parse(init.body) : undefined });
    const route = routes[key];
    if (!route) return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    const { status = 200, body, raw } = await route(u, init);
    return new Response(raw ?? JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
  impl.calls = calls;
  return impl;
}

test('requests use the documented base URL and "Authorization: Token <key>" (no Bearer)', async () => {
  const fetchImpl = fakeCuelinks({ 'GET /ping': () => ({ body: { status: 'ok', version: '3.0', publisher: { currency: 'INR' } } }) });
  const client = createCuelinksClient({ apiKey: KEY, fetchImpl });
  const result = await client.ping();
  assert.equal(result.publisher.currency, 'INR');
  const call = fetchImpl.calls[0];
  assert.equal(`${call.url.origin}${call.url.pathname}`, `${CUELINKS_BASE_URL}/ping`);
  assert.equal(call.init.headers.Authorization, `Token ${KEY}`);
  assert.ok(!call.url.href.includes(KEY), 'the key never goes in the URL');
});

test('link conversion sends url, channel_id and subid, and unwraps the documented { data } envelope', async () => {
  const fetchImpl = fakeCuelinks({
    'POST /links/convert': (u, init) => {
      const body = JSON.parse(init.body);
      return {
        body: {
          data: {
            tracking_url: `https://linksredirect.test-only.invalid/?cid=456&subid=${body.subid}&url=${encodeURIComponent(body.url)}`,
            affiliated: true,
            original_url: body.url,
            campaign: { id: 9001, name: 'TEST ONLY Campaign' },
          },
        },
      };
    },
  });
  const client = createCuelinksClient({ apiKey: KEY, fetchImpl });
  const result = await client.convertLink({ url: 'https://test-only-shop.invalid/p/1', channelId: 456, subid: 'fw42' });
  assert.equal(result.affiliated, true);
  assert.equal(result.campaign.id, 9001);
  assert.deepEqual(fetchImpl.calls[0].body, { url: 'https://test-only-shop.invalid/p/1', channel_id: 456, subid: 'fw42' });
  assert.equal(fetchImpl.calls[0].init.headers['Content-Type'], 'application/json');
});

test('API errors carry the status and the documented { error } message, never the key', async () => {
  const fetchImpl = fakeCuelinks({
    'GET /ping': () => ({ status: 401, body: { error: 'Invalid or expired API key' } }),
    'GET /campaigns': () => ({ status: 403, body: { error: "This API key lacks the 'read:campaigns' scope" } }),
    'GET /offers': () => ({ status: 429, body: { error: 'Daily limit reached', limit: 100, used: 100, resets_at: '2026-11-12T00:00:00Z' } }),
    'GET /transactions': () => ({ status: 500, raw: '<html>oops</html>' }),
  });
  const client = createCuelinksClient({ apiKey: KEY, fetchImpl });
  await assert.rejects(client.ping(), (e) => e instanceof CuelinksError && e.status === 401 && /Invalid or expired/.test(e.message) && !e.message.includes(KEY));
  await assert.rejects(client.listCampaigns(), (e) => e.status === 403 && /read:campaigns/.test(e.message));
  await assert.rejects(client.listOffers(), (e) => e.status === 429 && e.limit === 100 && e.resetsAt === '2026-11-12T00:00:00Z');
  await assert.rejects(client.listTransactions(), (e) => e.status === 500 && /HTTP 500/.test(e.message));
});

test('a slow API times out with a clear error', async () => {
  // A request that never answers. AbortSignal.timeout does not keep Node running by itself (a real request's socket
  // would), so an interval holds the event loop open until the abort fires; otherwise Node 22 ends the test early.
  const fetchImpl = (url, init) => new Promise((resolve, reject) => {
    const keepAlive = setInterval(() => {}, 1000);
    init.signal.addEventListener('abort', () => { clearInterval(keepAlive); reject(init.signal.reason); });
  });
  const client = createCuelinksClient({ apiKey: KEY, fetchImpl, timeoutMs: 50 });
  await assert.rejects(client.ping(), (e) => e.status === 0 && /timed out after 50 ms/.test(e.message));
});

test('list endpoints follow meta.next_page and send per_page and array filters as documented', async () => {
  const fetchImpl = fakeCuelinks({
    'GET /campaigns': (u) => {
      const page = Number(u.searchParams.get('page'));
      return { body: { data: [{ id: page }], meta: { page, next_page: page < 3 ? page + 1 : null } } };
    },
  });
  const client = createCuelinksClient({ apiKey: KEY, fetchImpl });
  const items = await client.listCampaigns({ country_id: 252, category_ids: [5, 12] });
  assert.deepEqual(items.map((c) => c.id), [1, 2, 3]);
  const first = fetchImpl.calls[0].url.searchParams;
  assert.equal(first.get('per_page'), '500');
  assert.equal(first.get('country_id'), '252');
  assert.deepEqual(first.getAll('category_ids[]'), ['5', '12']);
});

test('money strings convert to minor units exactly, including stripped trailing zeros', () => {
  assert.equal(moneyToMinorUnits('20288.7'), 2028870);
  assert.equal(moneyToMinorUnits('1250.00'), 125000);
  assert.equal(moneyToMinorUnits('0'), 0);
  assert.equal(moneyToMinorUnits('-15.5'), -1550);
  for (const bad of [null, undefined, '', 'abc', '1.234', '1,250.00']) assert.equal(moneyToMinorUnits(bad), null);
});

test('sub IDs are "fw" + click id and are read back only in that exact form', () => {
  assert.equal(subIdForClick(42), 'fw42');
  assert.equal(matchClickIdFromSubId('fw42'), 42);
  for (const other of ['fw', 'fwx', 'user_7', '42', null, 'fw42 ']) assert.equal(matchClickIdFromSubId(other), null);
});

test('the adapter uses tracking_url only when Cuelinks reports affiliated: true over https', async () => {
  let reply = {};
  setCuelinksClientForTests(createCuelinksClient({
    apiKey: KEY,
    fetchImpl: fakeCuelinks({ 'POST /links/convert': () => ({ body: { data: reply } }) }),
  }));
  const productUrl = 'https://test-only-shop.invalid/p/7';

  reply = { tracking_url: 'https://linksredirect.test-only.invalid/?cid=1&subid=fw7', affiliated: true, campaign: { id: 77 } };
  assert.deepEqual(await cuelinks.buildAffiliateUrl(productUrl, { subId: 'fw7' }), {
    url: reply.tracking_url, affiliated: true, network: 'cuelinks', campaignId: 77,
  });

  reply = { tracking_url: 'https://linksredirect.test-only.invalid/?cid=1&subid=fw7', affiliated: false, campaign: null };
  assert.deepEqual(await cuelinks.buildAffiliateUrl(productUrl, { subId: 'fw7' }), {
    url: productUrl, affiliated: false, network: 'cuelinks', campaignId: null,
  });

  reply = { tracking_url: 'http://insecure.test-only.invalid/x', affiliated: true, campaign: { id: 77 } };
  assert.equal((await cuelinks.buildAffiliateUrl(productUrl, {})).url, productUrl, 'a non-https tracking URL is never used');
});

test('resolveOutbound falls back to the plain retailer URL when Cuelinks fails', async () => {
  setCuelinksClientForTests(createCuelinksClient({
    apiKey: KEY,
    fetchImpl: fakeCuelinks({ 'POST /links/convert': () => ({ status: 500, body: { error: 'down' } }) }),
  }));
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await resolveOutbound({ retailerSlug: 'test-only-shop', productUrl: 'https://test-only-shop.invalid/p', context: { subId: 'fw1' } });
    assert.deepEqual(result, { url: 'https://test-only-shop.invalid/p', network: 'cuelinks', affiliated: false, campaignId: null });
  } finally {
    console.error = originalError;
  }
});

test('domains are normalised for matching campaigns to retailers', () => {
  assert.equal(normaliseDomain('https://www.Test-Only-Shop.invalid/path?x=1'), 'test-only-shop.invalid');
  assert.equal(normaliseDomain('www.test-only-shop.invalid'), 'test-only-shop.invalid');
  assert.equal(normaliseDomain(''), null);
});

test('offer dates are read as whole days in Indian Standard Time', () => {
  assert.equal(istStartOfDay('2026-11-30').toISOString(), '2026-11-29T18:30:00.000Z');
  assert.equal(istEndOfDay('2026-11-30').toISOString(), '2026-11-30T18:29:59.000Z');
  assert.equal(istEndOfDay('30/11/2026'), null);
});

test('dates outside the MySQL TIMESTAMP range are stored as no date instead of failing the sync', async () => {
  const { withinTimestampRange } = await import('../src/services/affiliate/cuelinksSync.js');
  assert.equal(withinTimestampRange(istEndOfDay('2099-12-31')), null);
  assert.equal(withinTimestampRange(istEndOfDay('1960-01-01')), null);
  assert.equal(withinTimestampRange(istEndOfDay('2030-06-30')).toISOString(), '2030-06-30T18:29:59.000Z');
  assert.equal(withinTimestampRange('2030-06-30'), null, 'only Date objects are accepted');
});
