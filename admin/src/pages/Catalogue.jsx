import { useSearchParams } from 'react-router-dom';
import { formatCount, formatDate } from '../lib.js';
import { useData } from '../useData.js';
import Pager from './Pager.jsx';

export default function Catalogue() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const offset = Number(params.get('offset') || 0);
  const products = useData('/products', { q, offset, limit: 50 });
  const retailers = useData('/retailers');

  return (
    <section>
      <h1>Catalogue</h1>
      <p className="muted">
        Products and offers come only from authorised imports (CSV, feeds) and the Cuelinks sync; they are not edited here.
        See docs/CATALOGUE_IMPORT.md. "Fresh" offers were checked recently enough to be shown to customers.
      </p>
      <h2>Retailers</h2>
      {retailers.error ? <p className="error" role="alert">{retailers.error}</p> : null}
      {retailers.data && !retailers.data.items.length ? <p className="empty">No retailers yet.</p> : null}
      {retailers.data && retailers.data.items.length ? (
        <table tabIndex={0}>
          <thead><tr><th scope="col">Retailer</th><th scope="col">Country</th><th scope="col">Offers</th><th scope="col">Last price check</th><th scope="col">Active coupons</th><th scope="col">Affiliate programme</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {retailers.data.items.map((r) => (
              <tr key={r.id}>
                <td>{r.name}<br /><span className="muted">{r.websiteUrl}</span></td>
                <td>{r.country || '—'}</td>
                <td>{formatCount(r.offers)}</td>
                <td>{formatDate(r.lastCheckedAt)}</td>
                <td>{formatCount(r.activeCoupons)}</td>
                <td>{r.affiliate ? `Cuelinks: ${r.affiliate.accessStatus}${r.affiliate.payout ? ` · ${r.affiliate.payout}` : ''}` : 'None recorded'}</td>
                <td>{r.isActive ? 'Active' : 'Inactive'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <h2>Products</h2>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); const p = new URLSearchParams(); const v = new FormData(e.currentTarget).get('q'); if (v) p.set('q', v); setParams(p); }}>
        <label>Search<input name="q" defaultValue={q} placeholder="Name, brand or slug" /></label>
        <button className="btn btn--ghost" type="submit">Search</button>
      </form>
      {products.error ? <p className="error" role="alert">{products.error}</p> : null}
      {products.data && !products.data.items.length ? <p className="empty">No products match.</p> : null}
      {products.data && products.data.items.length ? (
        <>
          <table tabIndex={0}>
            <thead><tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col">GTIN</th><th scope="col">Image</th><th scope="col">Offers (fresh)</th><th scope="col">Last checked</th></tr></thead>
            <tbody>
              {products.data.items.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}<br /><span className="muted">{p.brand || 'No brand'} · {p.slug}</span></td>
                  <td>{p.category || '—'}</td>
                  <td><code>{p.gtin || '—'}</code></td>
                  <td>{p.hasImage ? 'Yes' : 'No'}</td>
                  <td>{formatCount(p.offers)} ({formatCount(p.freshOffers)})</td>
                  <td>{formatDate(p.lastCheckedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager total={products.data.total} offset={offset} limit={50} />
        </>
      ) : null}
    </section>
  );
}
