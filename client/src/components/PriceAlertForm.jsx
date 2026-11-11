import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice, toMinorUnits, MARKET_CURRENCY } from '../lib/api.js';

// Creates a price alert for one product. The current best price shown here is the verified in-stock offer
// passed in by the product page; the alert fires only when a real imported price reaches the target.
export default function PriceAlertForm({ productId, bestOffer, signedIn }) {
  const [value, setValue] = useState('');
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  if (!signedIn) {
    return <p className="muted" style={{ margin: 0 }}><Link to="/login">Log in</Link> to get an email when the price drops.</p>;
  }

  const submit = async (e) => {
    e.preventDefault();
    const targetPrice = toMinorUnits(value);
    if (targetPrice === null) return setStatus({ type: 'error', text: 'Enter a target price above zero, with at most 2 decimals.' });
    setBusy(true);
    setStatus({ type: '', text: '' });
    try {
      await api('/api/alerts', { method: 'POST', body: { productId, targetPrice } });
      setStatus({ type: 'notice', text: `Alert set. We will email you when an in-stock offer is at or below ${formatPrice(targetPrice, MARKET_CURRENCY)}.` });
      setValue('');
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form className="row" onSubmit={submit} style={{ alignItems: 'flex-end' }}>
      <div className="field">
        <label htmlFor="alert-target">Alert me at ({MARKET_CURRENCY})</label>
        <input id="alert-target" className="input" type="number" min="0.01" step="0.01" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required
          placeholder={bestOffer ? String(Math.floor(bestOffer.priceCents / 100)) : ''} />
      </div>
      <button className="btn btn--ghost" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Set price alert'}</button>
      {status.text ? <p className={status.type} role="status" style={{ flexBasis: '100%', margin: 0 }}>{status.text}</p> : null}
    </form>
  );
}
