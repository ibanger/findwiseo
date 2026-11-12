import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatPrice, formatCheckedAt } from '../lib/api.js';
import { useMarket } from '../lib/MarketContext.jsx';
import PriceEstimate from '../components/PriceEstimate.jsx';
import { useAuth } from '../lib/AuthContext.jsx';
import { setPageMeta } from '../lib/seo.js';
import { addToCompare, getCompareIds, onCompareChange } from '../lib/compareTray.js';
import PriceHistoryChart from '../components/PriceHistoryChart.jsx';
import PriceAlertForm from '../components/PriceAlertForm.jsx';

export default function ProductDetail() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [product, setProduct] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [compareIds, setCompareIds] = useState(() => getCompareIds());
  const { country, currency: MARKET_CURRENCY, markets } = useMarket();

  useEffect(() => onCompareChange(() => setCompareIds(getCompareIds())), []);

  useEffect(() => {
    setProduct(null);
    setHistory(null);
    setError('');
    setNotice('');
    api(`/api/products/${encodeURIComponent(slug)}`, { query: { country } }).then((d) => setProduct(d.product)).catch((e) => setError(e.message));
    api(`/api/products/${encodeURIComponent(slug)}/price-history`, { query: { days: 90 } }).then(setHistory).catch(() => setHistory(null));
  }, [slug, country]);

  useEffect(() => {
    if (!product) return;
    setPageMeta({
      title: `${product.name} | FINDWISEO`,
      description: product.description
        ? product.description.slice(0, 155)
        : `Compare retailer offers, specifications and price history for ${product.name} on FINDWISEO.`,
      path: `/product/${product.slug || slug}`,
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

  const compare = () => {
    const result = addToCompare(product.id);
    setNotice(result.ok ? 'Added to your comparison.' : result.reason);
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

  const inCompare = compareIds.includes(product.id);
  const marketOffers = product.offers.filter((o) => o.currency === MARKET_CURRENCY);
  const otherCurrencyOffers = product.offers.filter((o) => o.currency !== MARKET_CURRENCY);
  const historyPoints = history ? history.points : [];

  const offerTable = (offers) => (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Retailer</th><th>Price</th><th>Stock</th><th>Price checked</th><th><span className="visually-hidden">Action</span></th></tr></thead>
        <tbody>
          {offers.map((o) => (
            <tr key={o.id}>
              <td>{o.retailer.name}</td>
              <td className="price">{formatPrice(o.priceCents, o.currency)}<PriceEstimate cents={o.priceCents} currency={o.currency} /></td>
              <td>{o.inStock ? 'In stock' : 'Out of stock'}</td>
              <td className="muted" style={{ fontSize: '0.875rem' }}>{formatCheckedAt(o.lastCheckedAt)}</td>
              <td><button className="btn btn--small" onClick={() => openOffer(o.id)}>View offer</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <section className="section">
      <div className="container stack">
        <nav className="muted" style={{ fontSize: '0.9rem' }} aria-label="Breadcrumb">
          <Link to="/discover">Discover</Link>{product.category ? <> / <Link to={`/discover/${product.category.slug}`}>{product.category.name}</Link></> : null}
        </nav>
        <div className={`product-head${product.imageUrl ? '' : ' product-head--no-image'}`}>
          {product.imageUrl ? (
            <img className="product-head__image" src={product.imageUrl} alt={product.name} referrerPolicy="no-referrer" />
          ) : null}
          <div className="stack">
            {product.brand ? <p className="eyebrow">{product.brand}</p> : null}
            <h1 style={{ fontSize: 'clamp(1.8rem, 4vw, 2.6rem)' }}>{product.name}</h1>
            {product.description ? <p>{product.description}</p> : null}
            {product.gtin ? <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>GTIN {product.gtin}</p> : null}
            <div className="row">
              {user ? <button className="btn btn--ghost" onClick={addToWishlist}>Add to wishlist</button> : <Link to="/login" className="btn btn--ghost">Log in to save</Link>}
              {inCompare
                ? <Link to="/compare" className="btn btn--ghost">In comparison: view</Link>
                : <button className="btn btn--ghost" onClick={compare}>Add to compare</button>}
            </div>
            {notice ? <p className="notice" role="status">{notice}</p> : null}
            <PriceAlertForm
              productId={product.id}
              signedIn={Boolean(user)}
              emailVerified={Boolean(user?.emailVerified)}
              bestOffer={product.offers.find((o) => o.inStock && o.currency === MARKET_CURRENCY) || null}
            />
          </div>
        </div>

        <h2>Offers</h2>
        <p className="muted" style={{ fontSize: '0.875rem', margin: 0 }}>
          Prices come from authorised retailer data and are shown only if they were checked in the last {product.offerMaxAgeHours} hours.
          Always confirm the price on the retailer's site before you buy. Some retailer links are affiliate links: we may earn a commission.{' '}
          <Link to="/affiliate-disclosure">Affiliate disclosure</Link>.
        </p>
        {product.offers.length === 0 ? (
          <div className="empty"><p>No current offers for this product from retailers selling to {markets.find((m) => m.code === country)?.name || country}.</p></div>
        ) : (
          <>
            {marketOffers.length ? offerTable(marketOffers) : null}
            {otherCurrencyOffers.length ? (
              <>
                <h3 style={{ marginTop: '1rem' }}>Offers in other currencies</h3>
                <p className="muted" style={{ fontSize: '0.875rem', margin: 0 }}>Shown in the retailer's currency. They are not converted or ranked against {MARKET_CURRENCY} prices.</p>
                {offerTable(otherCurrencyOffers)}
              </>
            ) : null}
          </>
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
          <div className="empty"><p>No specifications have been supplied for this product.</p></div>
        )}

        <h2>Price history (90 days)</h2>
        {historyPoints.length > 0 ? (
          <>
            <PriceHistoryChart points={historyPoints} currency={MARKET_CURRENCY} />
            <details>
              <summary>All recorded prices ({historyPoints.length})</summary>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Retailer</th><th>Price</th></tr></thead>
                  <tbody>
                    {historyPoints.map((p, i) => (
                      <tr key={i}>
                        <td>{new Date(p.recordedAt).toLocaleDateString()}</td>
                        <td>{p.retailer}</td>
                        <td>{formatPrice(p.priceCents, p.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ) : (
          <div className="empty"><p>No price history recorded yet. A price is recorded each time an import or feed sync finds a new or changed price.</p></div>
        )}
      </div>
    </section>
  );
}
