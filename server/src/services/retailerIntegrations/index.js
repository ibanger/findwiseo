// Retailer integration architecture.
// Each retailer or network integration implements the same small interface. The Cuelinks adapter is a placeholder
// until the approved Cuelinks phase. No endpoints are invented here: the adapter only exists to hold the seam.

const adapters = new Map();

export function registerAdapter(name, adapter) {
  adapters.set(name, adapter);
}

// Adapter interface:
// {
//   name: string,
//   isConfigured(): boolean,
//   buildAffiliateUrl(productUrl: string): Promise<string>   // throws if not configured
// }

export async function getOutboundUrl({ retailerSlug, productUrl }) {
  // Only use an affiliate adapter if one is registered AND configured. Otherwise, the plain retailer URL.
  const adapter = adapters.get(retailerSlug) || adapters.get('cuelinks');
  if (adapter && adapter.isConfigured()) {
    try {
      return await adapter.buildAffiliateUrl(productUrl);
    } catch (error) {
      console.error(`Affiliate adapter failed for ${retailerSlug}:`, error.message);
    }
  }
  return productUrl;
}
