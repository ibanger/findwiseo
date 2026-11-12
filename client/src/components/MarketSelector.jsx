import { useMarket } from '../lib/MarketContext.jsx';

const DISPLAY_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

// Country (which retailers and prices you see) and an optional currency for estimates.
export default function MarketSelector() {
  const { markets, country, currency, displayCurrency, setCountry, setDisplayCurrency, rates } = useMarket();
  return (
    <div className="market-selector">
      <label>
        <span className="visually-hidden">Shopping country</span>
        <select className="select select--small" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Shopping country">
          {markets.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
        </select>
      </label>
      <label>
        <span className="visually-hidden">Show estimates in</span>
        <select className="select select--small" value={displayCurrency} onChange={(e) => setDisplayCurrency(e.target.value)} aria-label="Show price estimates in" disabled={!rates}>
          {DISPLAY_CURRENCIES.map((c) => <option key={c} value={c}>{c === currency ? `${c} (prices)` : `${c} (estimates)`}</option>)}
        </select>
      </label>
    </div>
  );
}
