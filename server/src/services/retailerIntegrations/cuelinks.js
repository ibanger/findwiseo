import { env } from '../../config/env.js';
import { registerAdapter } from './index.js';
import { createCuelinksClient } from './cuelinksClient.js';

// Cuelinks affiliate link adapter (Publisher API v3, POST /links/convert, scope write:links).
//
// - Credentials stay server-side in env and are never sent to the browser.
// - A link is converted per click, with that click's sub ID, so a later transaction (sub_id / aff_sub) can be
//   matched to the click. The docs describe no way to build links without the API, so none is attempted.
// - The tracking_url is used only when Cuelinks reports affiliated: true (active campaign the account can use).
//   Otherwise the shopper goes straight to the plain retailer URL, without an extra redirect.
// - Any failure, including a timeout, is handled by the resolver, which falls back to the plain retailer URL.

let client = null;
let clientKey = null;

function getClient() {
  if (!client || clientKey !== env.cuelinks.apiKey) {
    client = createCuelinksClient({ apiKey: env.cuelinks.apiKey, timeoutMs: env.cuelinks.timeoutMs });
    clientKey = env.cuelinks.apiKey;
  }
  return client;
}

// For tests: use a client built with a test double for fetch.
export function setCuelinksClientForTests(testClient) {
  client = testClient;
  clientKey = env.cuelinks.apiKey;
}

const cuelinksAdapter = {
  name: 'cuelinks',
  isConfigured() {
    return Boolean(env.cuelinks.apiKey);
  },
  // Returns { url, affiliated, network, campaignId }.
  async buildAffiliateUrl(productUrl, context = {}) {
    if (!this.isConfigured()) throw new Error('Cuelinks is not configured');
    const result = await getClient().convertLink({
      url: productUrl,
      channelId: env.cuelinks.channelId || undefined,
      subid: context.subId,
    });
    const campaignId = result?.campaign?.id ? Number(result.campaign.id) : null;
    const trackingUrl = typeof result?.tracking_url === 'string' ? result.tracking_url : '';
    if (result?.affiliated === true && /^https:\/\//i.test(trackingUrl)) {
      return { url: trackingUrl, affiliated: true, network: 'cuelinks', campaignId };
    }
    // Not affiliated (no active campaign, or no access yet): no commission is possible, so skip the redirect.
    return { url: productUrl, affiliated: false, network: 'cuelinks', campaignId };
  },
};

registerAdapter('cuelinks', cuelinksAdapter);
export default cuelinksAdapter;
