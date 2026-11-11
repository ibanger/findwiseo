// Converted amounts are ESTIMATES from European Central Bank reference rates (per 1 EUR). They are never prices:
// stored prices, sorting, filters and alerts always use the retailer's own price and currency.
export function convertMinor(amountMinor, from, to, rates) {
  if (amountMinor === null || amountMinor === undefined) return null;
  if (from === to) return amountMinor;
  if (!rates || !rates[from] || !rates[to]) return null;
  return Math.round((amountMinor / rates[from]) * rates[to]);
}

// Country to market currency, mirroring server/src/config/markets.js (the server's /api/markets is authoritative).
export const DEFAULT_COUNTRY = 'IN';
