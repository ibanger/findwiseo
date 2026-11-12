// Markets a shopper can choose. Each market lists offers in its own currency only; other currencies are shown as
// labelled estimates, never as prices. Add a market here only when retailers for it are actually in the catalogue.
export const MARKETS = {
  IN: { name: 'India', currency: 'INR' },
  US: { name: 'United States', currency: 'USD' },
  GB: { name: 'United Kingdom', currency: 'GBP' },
  DE: { name: 'Germany', currency: 'EUR' },
  FR: { name: 'France', currency: 'EUR' },
  IE: { name: 'Ireland', currency: 'EUR' },
};

export const isSupportedMarket = (code) => Object.prototype.hasOwnProperty.call(MARKETS, code);
export const marketCurrency = (code) => (isSupportedMarket(code) ? MARKETS[code].currency : null);
