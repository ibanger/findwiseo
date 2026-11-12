import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, toMinorUnits } from '../lib/api.js';
import { useMarket } from '../lib/MarketContext.jsx';
import { flattenCategoryTree } from '../lib/categories.js';
import ProductCard from '../components/ProductCard.jsx';
import Pagination from '../components/Pagination.jsx';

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
  const category = params.get('category') || '';
  const brand = params.get('brand') || '';
  const inStock = params.get('inStock') === 'true';
  const retailer = params.get('retailer') || '';
  const navigate = useNavigate();
  const { country, currency } = useMarket();

  const [draft, setDraft] = useState(q);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [retailers, setRetailers] = useState([]);
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => setDraft(q), [q]);

  // Filter choices come from the catalogue itself, so only categories and brands that exist are offered.
  useEffect(() => {
    api('/api/categories').then((d) => setCategories(d.categories.filter((c) => c.productCount > 0))).catch(() => {});
    api('/api/brands').then((d) => setBrands(d.brands)).catch(() => {});
    api('/api/retailers').then((d) => setRetailers(d.retailers)).catch(() => {});
  }, []);

  const categoryOptions = useMemo(() => flattenCategoryTree(categories), [categories]);

  // Autocomplete from catalogue names and brands, after a short pause in typing.
  useEffect(() => {
    const text = draft.trim();
    if (text.length < 2 || text === q) {
      setSuggestions([]);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      api('/api/products/suggest', { query: { q: text } })
        .then((d) => active && setSuggestions(d.suggestions))
        .catch(() => active && setSuggestions([]));
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [draft, q]);

  const onDraftChange = (value) => {
    // Choosing a product suggestion goes straight to that product; anything else stays a search.
    const product = suggestions.find((s) => s.type === 'product' && s.label === value);
    if (product) {
      navigate(`/product/${product.slug}`);
      return;
    }
    setDraft(value);
  };

  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    api('/api/products/search', {
      query: {
        q,
        sort,
        // The chosen market's retailers, priced in its own currency; price filters use the same currency.
        country,
        currency,
        minPrice: toMinorUnits(minPrice) ?? undefined,
        maxPrice: toMinorUnits(maxPrice) ?? undefined,
        category: category || undefined,
        brand: brand || undefined,
        retailer: retailer || undefined,
        inStock: inStock ? 'true' : undefined,
        page,
        pageSize: 20,
      },
    })
      .then((d) => active && setResult(d))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [q, sort, minPrice, maxPrice, category, brand, retailer, inStock, page, country, currency]);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => {
      if (value === '' || value === undefined) next.delete(key);
      else next.set(key, value);
    });
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };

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
            <input id="q" className="input" value={draft} onChange={(e) => onDraftChange(e.target.value)} placeholder="e.g. headphones" list="search-suggestions" autoComplete="off" />
            <datalist id="search-suggestions">
              {suggestions.map((s) => <option key={`${s.type}:${s.label}`} value={s.label}>{s.type === 'brand' ? 'Brand' : 'Product'}</option>)}
            </datalist>
          </div>
          <div className="field">
            <label htmlFor="min">Min price ({currency})</label>
            <input id="min" className="input" type="number" min="0" value={minPrice} onChange={(e) => update({ minPrice: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="max">Max price ({currency})</label>
            <input id="max" className="input" type="number" min="0" value={maxPrice} onChange={(e) => update({ maxPrice: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="category">Category</label>
            <select id="category" className="select" value={category} onChange={(e) => update({ category: e.target.value })}>
              <option value="">All categories</option>
              {categoryOptions.map((c) => <option key={c.id} value={c.slug}>{`${'\u00a0\u00a0'.repeat(c.depth)}${c.name}`}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="brand">Brand</label>
            <select id="brand" className="select" value={brand} onChange={(e) => update({ brand: e.target.value })}>
              <option value="">All brands</option>
              {brands.map((b) => <option key={b.brand} value={b.brand}>{b.brand}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="retailer">Retailer</label>
            <select id="retailer" className="select" value={retailer} onChange={(e) => update({ retailer: e.target.value })}>
              <option value="">All retailers</option>
              {retailers.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
            </select>
          </div>
          <label className="checkbox-inline">
            <input type="checkbox" checked={inStock} onChange={(e) => update({ inStock: e.target.checked ? 'true' : '' })} />
            In stock only
          </label>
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
            <p className="muted" aria-live="polite">{result.total} {result.total === 1 ? 'result' : 'results'}</p>
            <div className="grid">{result.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
            <Pagination page={page} total={result.total} pageSize={result.pageSize} onPage={(n) => update({ page: String(n) })} />
          </>
        ) : null}
      </div>
    </section>
  );
}
