// Single source of truth for the currencies the catalogue, API and preferences accept.
// Launch market is India (INR). Others are accepted so the schema stays global-ready.
export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

export function isSupportedCurrency(code) {
  return SUPPORTED_CURRENCIES.includes(code);
}
