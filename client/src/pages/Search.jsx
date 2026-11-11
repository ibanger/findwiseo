import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, toMinorUnits, MARKET_CURRENCY } from '../lib/api.js';
import ProductCard from '../components/ProductCard.jsx';

const SORTS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'name', label: 'Name' },
];

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const sort = params.get('sort') || 'relevance';
  const minPrice = params.get('minPrice') || '';
  const maxPrice = params.get('maxPrice') || '';
  const page = Number(params.get('page') || 1);

  const [draft, setDraft] = useState(q);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => setDraft(q), [q]);

  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    api('/api/products/search', {
      query: {
        q,
        sort,
        // Filters are in the market currency, which is also the currency of the listing prices.
        currency: MARKET_CURRENCY,
        minPrice: toMinorUnits(minPrice) ?? undefined,
        maxPrice: toMinorUnits(maxPrice) ?? undefined,
        page,
        pageSize: 20,
      },
    })
      .then((d) => active && setResult(d))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [q, sort, minPrice, maxPrice, page]);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => {
      if (value === '' || value === undefined) next.delete(key);
      else next.set(key, value);
    });
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };

  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">Search</p>
        <h1>Find a product</h1>
        <form
          className="filters"
          onSubmit={(e) => { e.preventDefault(); update({ q: draft.trim() }); }}
          role="search"
        >
          <div className="field" style={{ flex: '2 1 260px' }}>
            <label htmlFor="q">Product or brand</label>
            <input id="q" className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. headphones" />
          </div>
          <div className="field">
            <label htmlFor="min">Min price ({MARKET_CURRENCY})</label>
            <input id="min" className="input" type="number" min="0" value={minPrice} onChange={(e) => update({ minPrice: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="max">Max price ({MARKET_CURRENCY})</label>
            <input id="max" className="input" type="number" min="0" value={maxPrice} onChange={(e) => update({ maxPrice: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="sort">Sort by</label>
            <select id="sort" className="select" value={sort} onChange={(e) => update({ sort: e.target.value })}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <button className="btn" type="submit">Search</button>
        </form>

        {error ? <p className="error">{error}</p> : null}
        {!result && !error ? <p className="muted">Searching…</p> : null}
        {result && result.items.length === 0 ? (
          <div className="empty"><p>No products match your search yet.</p></div>
        ) : null}
        {result && result.items.length > 0 ? (
          <>
            <p className="muted">{result.total} results</p>
            <div className="grid">{result.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
            <nav className="row" aria-label="Pagination" style={{ justifyContent: 'center', marginTop: '1.5rem' }}>
              <button className="btn btn--ghost btn--small" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>Previous</button>
              <span className="muted">Page {page} of {totalPages}</span>
              <button className="btn btn--ghost btn--small" disabled={page >= totalPages} onClick={() => update({ page: String(page + 1) })}>Next</button>
            </nav>
          </>
        ) : null}
      </div>
    </section>
  );
}
