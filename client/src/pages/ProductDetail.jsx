import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatPrice } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { setPageMeta } from '../lib/seo.js';

export default function ProductDetail() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [product, setProduct] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setProduct(null);
    setError('');
    api(`/api/products/${slug}`).then((d) => setProduct(d.product)).catch((e) => setError(e.message));
    api(`/api/products/${slug}/price-history`, { query: { days: 90 } }).then(setHistory).catch(() => setHistory(null));
  }, [slug]);

  useEffect(() => {
    if (!product) return;
    setPageMeta({
      title: `${product.name} | findwiseo`,
      description: product.description
        ? product.description.slice(0, 155)
        : `Compare retailer offers, specifications and price history for ${product.name} on findwiseo.`,
    });
  }, [product]);

  const addToWishlist = async () => {
    try {
      await api('/api/wishlist', { method: 'POST', body: { productId: product.id } });
      setNotice('Added to your wishlist.');
    } catch (e) {
      setNotice(e.message);
    }
  };

  const openOffer = async (offerId) => {
    // Popup blockers only allow window.open during the click itself, not after an await.
    // So the tab is opened now and pointed at the retailer once the server has recorded the click.
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null; // the retailer page must not be able to control this page
    try {
      const { url } = await api(`/api/offers/${offerId}/out`);
      // Only open web links. Blocks javascript: or other unexpected schemes from the database.
      if (!/^https?:\/\//i.test(url)) throw new Error('This offer link is not valid.');
      if (tab) tab.location.replace(url);
      else window.location.assign(url); // the browser refused a new tab: continue in this one
    } catch (e) {
      if (tab) tab.close();
      setNotice(e.message);
    }
  };

  if (error) return <section className="section container"><p className="error">{error}</p></section>;
  if (!product) return <section className="section container"><p className="muted">Loading…</p></section>;

  return (
    <section className="section">
      <div className="container stack">
        <nav className="muted" style={{ fontSize: '0.9rem' }}>
          <Link to="/discover">Discover</Link>{product.category ? <> / <Link to={`/discover/${product.category.slug}`}>{product.category.name}</Link></> : null}
        </nav>
        <p className="eyebrow">{product.brand}</p>
        <h1 style={{ fontSize: 'clamp(1.8rem, 4vw, 2.6rem)' }}>{product.name}</h1>
        {product.description ? <p>{product.description}</p> : null}

        <div className="row">
          {user ? <button className="btn btn--ghost" onClick={addToWishlist}>Add to wishlist</button> : <Link to="/login" className="btn btn--ghost">Log in to save</Link>}
          <Link to={`/compare?ids=${product.id}`} className="btn btn--ghost">Compare</Link>
        </div>
        {notice ? <p className="notice">{notice}</p> : null}

        <h2>Offers</h2>
        {product.offers.length === 0 ? (
          <div className="empty"><p>No retailer offers are listed for this product yet.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Retailer</th><th>Price</th><th>Stock</th><th></th></tr></thead>
              <tbody>
                {product.offers.map((o) => (
                  <tr key={o.id}>
                    <td>{o.retailer.name}</td>
                    <td className="price">{formatPrice(o.priceCents, o.currency)}</td>
                    <td>{o.inStock ? 'In stock' : 'Out of stock'}</td>
                    <td><button className="btn btn--small" onClick={() => openOffer(o.id)}>View offer</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h2>Specifications</h2>
        {product.specs && Object.keys(product.specs).length > 0 ? (
          <div className="table-wrap">
            <table>
              <tbody>
                {Object.entries(product.specs).map(([key, value]) => (
                  <tr key={key}><th>{key}</th><td>{String(value)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty"><p>Specifications will appear once they are added to the catalogue.</p></div>
        )}

        <h2>Price history (90 days)</h2>
        {history && history.points.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Retailer</th><th>Price</th></tr></thead>
              <tbody>
                {history.points.map((p, i) => (
                  <tr key={i}>
                    <td>{new Date(p.recordedAt).toLocaleDateString()}</td>
                    <td>{p.retailer}</td>
                    <td>{formatPrice(p.priceCents, p.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty"><p>No price history recorded yet.</p></div>
        )}
      </div>
    </section>
  );
}
