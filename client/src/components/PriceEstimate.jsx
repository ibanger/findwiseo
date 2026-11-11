import { formatPrice } from '../lib/api.js';
import { convertMinor } from '../lib/currency.js';
import { useMarket } from '../lib/MarketContext.jsx';

// "≈ $12.34 est." next to a real price, when the shopper asked to see another currency and a recent ECB
// reference rate exists. Never shown in place of the price.
export default function PriceEstimate({ cents, currency }) {
  const { displayCurrency, rates } = useMarket();
  if (!rates || !displayCurrency || displayCurrency === currency) return null;
  const converted = convertMinor(cents, currency, displayCurrency, rates.rates);
  if (converted === null) return null;
  return (
    <span className="estimate" title={`Estimate using the European Central Bank reference rate of ${rates.date}. Not a price: the retailer charges ${currency}.`}>
      {' '}≈ {formatPrice(converted, displayCurrency)} <abbr title="estimate">est.</abbr>
    </span>
  );
}
