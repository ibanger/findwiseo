// Cuelinks Publisher API v3 client. Every endpoint, parameter and field used here is taken from the official
// documentation at https://developers.cuelinks.com/docs (read 2026-11-11):
//   base URL      https://developers.cuelinks.com/pub_api/v3
//   auth header   Authorization: Token <API key>   (no "Bearer")
//   errors        JSON body { "error": "..." }; 401, 403 (missing scope), 404, 422, 429, 500
//   pagination    page, per_page (max 500; reports max 100) with meta.next_page
// Nothing else is assumed. In particular Cuelinks provides no product catalogue or product prices.
//
// The API key is only ever placed in the Authorization header. It never appears in errors, logs or URLs.

export const CUELINKS_BASE_URL = 'https://developers.cuelinks.com/pub_api/v3';
const MAX_PER_PAGE = 500;

export class CuelinksError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.name = 'CuelinksError';
    this.status = status;
    Object.assign(this, details);
  }
}

function toQueryString(query = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(`${key}[]`, String(v)));
    else params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function createCuelinksClient({ apiKey, timeoutMs = 10_000, fetchImpl = fetch, baseUrl = CUELINKS_BASE_URL }) {
  if (!apiKey) throw new Error('Cuelinks API key is not configured');

  async function request(method, path, { query, body, timeout = timeoutMs } = {}) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}${toQueryString(query)}`, {
        method,
        headers: {
          Authorization: `Token ${apiKey}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new CuelinksError(0, timedOut ? `Cuelinks ${path} timed out after ${timeout} ms` : `Cuelinks ${path} could not be reached`);
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const message = payload && typeof payload.error === 'string' ? payload.error : `HTTP ${response.status}`;
      const extra = response.status === 429 && payload ? { limit: payload.limit, used: payload.used, resetsAt: payload.resets_at } : {};
      throw new CuelinksError(response.status, `Cuelinks ${path}: ${message}`, extra);
    }
    if (payload === null) throw new CuelinksError(response.status, `Cuelinks ${path}: response was not JSON`);
    return payload;
  }

  // Lists every page of a paginated endpoint. Stops at meta.next_page = null, or after maxPages as a safety net.
  async function listAll(path, query = {}, { maxPages = 200 } = {}) {
    const items = [];
    let page = 1;
    for (let n = 0; n < maxPages; n += 1) {
      const result = await request('GET', path, { query: { ...query, page, per_page: query.per_page || MAX_PER_PAGE } });
      items.push(...(Array.isArray(result.data) ? result.data : []));
      const next = result.meta?.next_page;
      if (!next) return items;
      page = next;
    }
    throw new CuelinksError(0, `Cuelinks ${path}: more than ${maxPages} pages; narrow the query`);
  }

  return {
    // GET /ping: any scope. Returns publisher.currency ("INR" or "USD") and the key's scopes.
    ping: () => request('GET', '/ping'),

    // POST /links/convert (scope write:links). Always returns tracking_url for a valid URL; "affiliated" is true only
    // when the campaign is active and the account has access. subid..subid5 are passed through to transactions.
    async convertLink({ url, channelId, subid, subid2, referralUrl, timeout }) {
      const body = { url };
      if (channelId) body.channel_id = channelId;
      if (subid) body.subid = subid;
      if (subid2) body.subid2 = subid2;
      if (referralUrl) body.referral_url = referralUrl;
      const result = await request('POST', '/links/convert', { body, timeout });
      // The documented example wraps the result in { data: {...} }; the field table does not. Accept both.
      return result && typeof result.data === 'object' && result.data !== null && !Array.isArray(result.data) ? result.data : result;
    },

    // GET /campaigns (scope read:campaigns). Filters: country_id (India = 252), access_status, campaign_type, q.
    listCampaigns: (query = {}, options) => listAll('/campaigns', query, options),

    // GET /offers (scope read:offers). Coupons and deals; valid_on defaults to today.
    listOffers: (query = {}, options) => listAll('/offers', query, options),

    // GET /transactions (scope read:transactions). updated_since (ISO 8601) overrides start_date / end_date.
    listTransactions: (query = {}, options) => listAll('/transactions', query, options),
  };
}

// Converts a decimal money string from the API ("20288.7", "1250.00", "0") into integer minor units.
// Returns null for null, empty or malformed values rather than guessing.
export function moneyToMinorUnits(value) {
  if (value === null || value === undefined || value === '') return null;
  const match = /^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(value).trim());
  if (!match) return null;
  const minor = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  return match[1] === '-' ? -minor : minor;
}
