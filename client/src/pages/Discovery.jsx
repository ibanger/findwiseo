import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useMarket } from '../lib/MarketContext.jsx';
import { categoryAncestors, categoryChildren } from '../lib/categories.js';
import ProductCard from '../components/ProductCard.jsx';
import Pagination from '../components/Pagination.jsx';

const PAGE_SIZE = 24;

export default function Discovery() {
  const { category } = useParams();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [categories, setCategories] = useState([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [result, setResult] = useState(null);
  const { country } = useMarket();
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/categories')
      .then((d) => setCategories(d.categories))
      .catch(() => setError('Could not load categories.'))
      .finally(() => setCategoriesLoaded(true));
  }, []);

  useEffect(() => {
    let active = true;
    setResult(null);
    // The API includes products in subcategories of the chosen category.
    api('/api/products/search', { query: { category, page, pageSize: PAGE_SIZE, sort: 'name', country } })
      .then((d) => active && setResult(d))
      .catch(() => active && setError('Could not load products.'));
    return () => { active = false; };
  }, [category, page, country]);

  const current = useMemo(() => categories.find((c) => c.slug === category), [categories, category]);
  const ancestors = useMemo(() => categoryAncestors(categories, category), [categories, category]);
  const children = useMemo(() => categoryChildren(categories, category).filter((c) => c.productCount > 0), [categories, category]);

  // An unknown category slug must not be presented as "All categories" with an empty list.
  if (category && categoriesLoaded && !error && !current) {
    return (
      <section className="section">
        <div className="container stack">
          <p className="eyebrow">Discover</p>
          <h1>Category not found</h1>
          <p>There is no category at this address.</p>
          <div><Link className="btn" to="/discover">Browse all categories</Link></div>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="container stack">
        <nav className="muted" style={{ fontSize: '0.9rem' }} aria-label="Breadcrumb">
          <Link to="/discover">Discover</Link>
          {ancestors.map((a) => <span key={a.id}> / <Link to={`/discover/${a.slug}`}>{a.name}</Link></span>)}
          {current ? <span> / {current.name}</span> : null}
        </nav>
        <h1>{current ? current.name : 'All categories'}</h1>
        {children.length ? (
          <div className="row" role="navigation" aria-label={current ? `Subcategories of ${current.name}` : 'Categories'}>
            {children.map((c) => (
              <Link key={c.id} className="badge" to={`/discover/${c.slug}`}>{c.name} ({c.productCount})</Link>
            ))}
          </div>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        {result === null && !error ? <p className="muted">Loading products…</p> : null}
        {result && result.items.length === 0 ? (
          <div className="empty"><p>No products in this view yet.</p></div>
        ) : null}
        {result && result.items.length > 0 ? (
          <>
            <p className="muted">{result.total} {result.total === 1 ? 'product' : 'products'}</p>
            <div className="grid">{result.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
            <Pagination page={page} total={result.total} pageSize={PAGE_SIZE} onPage={(n) => setParams(n > 1 ? { page: String(n) } : {})} />
          </>
        ) : null}
      </div>
    </section>
  );
}
