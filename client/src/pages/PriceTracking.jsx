import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice, toMinorUnits } from '../lib/api.js';
import { useMarket } from '../lib/MarketContext.jsx';
import { useAuth } from '../lib/AuthContext.jsx';

// Price history lookup by product slug. Alerts are managed here for signed-in users.
export default function PriceTracking() {
  const { user } = useAuth();
  const { currency: MARKET_CURRENCY } = useMarket();
  const [slug, setSlug] = useState('');
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [alertPrice, setAlertPrice] = useState('');
  const [productId, setProductId] = useState(null);
  const [notice, setNotice] = useState('');

  const lookup = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setHistory(null);
    try {
      const cleanSlug = slug.trim();
      const data = await api(`/api/products/${encodeURIComponent(cleanSlug)}/price-history`, { query: { days: 90 } });
      const product = await api(`/api/products/${encodeURIComponent(cleanSlug)}`);
      setHistory(data);
      setProductId(product.product.id);
    } catch (err) {
      setError(err.message);
    }
  };

  const createAlert = async (e) => {
    e.preventDefault();
    const targetPrice = toMinorUnits(alertPrice);
    if (!productId || targetPrice === null) return setNotice('Enter a target price above zero, with at most 2 decimals.');
    try {
      await api('/api/alerts', { method: 'POST', body: { productId, targetPrice, currency: MARKET_CURRENCY } });
      setNotice('Price alert created.');
      setAlertPrice('');
    } catch (err) {
      setNotice(err.message);
    }
  };

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">Price tracking</p>
        <h1>Price history</h1>
        <p>Enter a product's URL slug (the last part of its product page address).</p>

        <form className="filters" onSubmit={lookup}>
          <div className="field" style={{ flex: '1 1 260px' }}>
            <label htmlFor="slug">Product slug</label>
            <input id="slug" className="input" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="example-product-slug" required />
          </div>
          <button className="btn" type="submit">Show history</button>
        </form>

        {error ? <p className="error">{error}</p> : null}

        {history ? (
          <>
            <h2>{history.product.name} (last {history.days} days)</h2>
            {history.points.length === 0 ? (
              <div className="empty"><p>No price history has been recorded for this product yet.</p></div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Retailer</th><th>Price</th></tr></thead>
                  <tbody>
                    {history.points.map((p, i) => (
                      <tr key={i}>
                        <td>{new Date(p.recordedAt).toLocaleString()}</td>
                        <td>{p.retailer}</td>
                        <td>{formatPrice(p.priceCents, p.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {user ? (
              <form className="card narrow" onSubmit={createAlert} style={{ marginTop: '1.5rem' }}>
                <h3>Alert me at a target price</h3>
                <div className="field">
                  <label htmlFor="target">Target price ({MARKET_CURRENCY})</label>
                  <input id="target" className="input" type="number" min="0.01" step="0.01" value={alertPrice} onChange={(e) => setAlertPrice(e.target.value)} required />
                </div>
                <button className="btn" type="submit">Create alert</button>
                {notice ? <p className="notice">{notice}</p> : null}
              </form>
            ) : (
              <p style={{ marginTop: '1rem' }}><Link to="/login">Log in</Link> to set price alerts.</p>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
