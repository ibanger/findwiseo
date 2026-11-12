import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const [wishlist, setWishlist] = useState(null);
  const [alerts, setAlerts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/wishlist').then((d) => setWishlist(d.items)).catch((e) => setError(e.message));
    api('/api/alerts').then((d) => setAlerts(d.alerts)).catch((e) => setError(e.message));
  }, []);

  const removeAlert = async (id) => {
    try {
      await api(`/api/alerts/${id}`, { method: 'DELETE' });
      setAlerts((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">Dashboard</p>
        <h1>Hello, {user?.displayName}</h1>
        {error ? <p className="error">{error}</p> : null}
        {user && !user.emailVerified ? (
          <p className="notice" role="status">
            Please confirm your email address: price alerts are only emailed to confirmed addresses. <Link to="/profile">Resend the link</Link>.
          </p>
        ) : null}

        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          <div className="card">
            <h3>Wishlist</h3>
            <p className="price">{wishlist ? wishlist.length : '—'} saved</p>
            <Link to="/wishlist">Open wishlist</Link>
          </div>
          <div className="card">
            <h3>Price alerts</h3>
            <p className="price">{alerts ? alerts.filter((a) => a.isActive).length : '—'} active</p>
            <Link to="/price-tracking">Track a product</Link>
          </div>
          <div className="card">
            <h3>Profile</h3>
            <p>Update your name and preferences.</p>
            <Link to="/profile">Edit profile</Link>
          </div>
        </div>

        <h2>Your price alerts</h2>
        {alerts && alerts.length === 0 ? (
          <div className="empty"><p>No price alerts yet.</p></div>
        ) : null}
        {alerts && alerts.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th>Target price</th><th></th></tr></thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={a.id}>
                    <td><Link to={`/product/${a.productSlug}`}>{a.productName}</Link></td>
                    <td>{formatPrice(a.targetPriceCents, a.currency)}</td>
                    <td><button className="btn btn--ghost btn--small" onClick={() => removeAlert(a.id)}>Delete</button></td>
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
