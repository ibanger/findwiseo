// Retailer integration architecture.
// Each retailer or network integration implements the same small interface. A retailer-specific adapter (registered
// under the retailer slug) wins over the network-wide Cuelinks adapter.

const adapters = new Map();

export function registerAdapter(name, adapter) {
  adapters.set(name, adapter);
}

// Adapter interface:
// {
//   name: string,
//   isConfigured(): boolean,
//   buildAffiliateUrl(productUrl: string, context?: { subId?: string }):
//     Promise<string | { url: string, affiliated: boolean, network: string, campaignId: number | null }>
// }

// Resolves where an outbound click should go, and how. Never throws: any adapter failure falls back to the plain
// retailer URL, so a network outage can never stop a shopper reaching the retailer.
// Returns { url, network, affiliated, campaignId }.
export async function resolveOutbound({ retailerSlug, productUrl, context = {} }) {
  const plain = { url: productUrl, network: null, affiliated: null, campaignId: null };
  const adapter = adapters.get(retailerSlug) || adapters.get('cuelinks');
  if (!adapter || !adapter.isConfigured()) return plain;
  try {
    const result = await adapter.buildAffiliateUrl(productUrl, context);
    if (typeof result === 'string') {
      return /^https?:\/\//i.test(result) ? { url: result, network: adapter.name, affiliated: true, campaignId: null } : plain;
    }
    if (result && typeof result.url === 'string' && /^https?:\/\//i.test(result.url)) {
      return {
        url: result.url,
        network: result.network || adapter.name,
        affiliated: result.affiliated === true,
        campaignId: result.campaignId ?? null,
      };
    }
    return plain;
  } catch (error) {
    // Message only: adapter errors never contain credentials (see cuelinksClient.js).
    console.error(`Affiliate adapter failed for ${retailerSlug}:`, error.message);
    return { ...plain, network: adapter.name, affiliated: false };
  }
}

// Kept for existing callers: the URL only.
export async function getOutboundUrl({ retailerSlug, productUrl, context }) {
  return (await resolveOutbound({ retailerSlug, productUrl, context })).url;
}
