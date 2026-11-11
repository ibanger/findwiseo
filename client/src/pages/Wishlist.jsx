import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice } from '../lib/api.js';

export default function Wishlist() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  const load = () => api('/api/wishlist').then((d) => setItems(d.items)).catch((e) => setError(e.message));

  useEffect(() => { load(); }, []);

  const remove = async (productId) => {
    try {
      await api(`/api/wishlist/${productId}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((i) => i.productId !== productId));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">Wishlist</p>
        <h1>Saved products</h1>
        {error ? <p className="error">{error}</p> : null}
        {items === null && !error ? <p className="muted">Loading…</p> : null}
        {items && items.length === 0 ? (
          <div className="empty">
            <p>Your wishlist is empty.</p>
            <Link to="/discover">Browse products</Link>
          </div>
        ) : null}
        {items && items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th>Best price</th><th></th></tr></thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td><Link to={`/product/${item.slug}`}>{item.name}</Link>{item.brand ? <div className="muted" style={{ fontSize: '0.85rem' }}>{item.brand}</div> : null}</td>
                    <td>{formatPrice(item.bestPriceCents, item.currency)}</td>
                    <td><button className="btn btn--ghost btn--small" onClick={() => remove(item.productId)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
