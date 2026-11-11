import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import ProductCard from '../components/ProductCard.jsx';

export default function Discovery() {
  const { category } = useParams();
  const [categories, setCategories] = useState([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/categories')
      .then((d) => setCategories(d.categories))
      .catch(() => setError('Could not load categories.'))
      .finally(() => setCategoriesLoaded(true));
  }, []);

  useEffect(() => {
    setProducts(null);
    api('/api/products/search', { query: { category, pageSize: 24 } })
      .then((d) => setProducts(d.items))
      .catch(() => setError('Could not load products.'));
  }, [category]);

  const current = useMemo(() => categories.find((c) => c.slug === category), [categories, category]);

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
        <p className="eyebrow">Discover</p>
        <h1>{current ? current.name : 'All categories'}</h1>
        <div className="row" role="navigation" aria-label="Categories">
          <Link className="badge" to="/discover">All</Link>
          {categories.map((c) => (
            <Link key={c.id} className="badge" to={`/discover/${c.slug}`}>{c.name}</Link>
          ))}
        </div>
        {error ? <p className="error">{error}</p> : null}
        {products === null && !error ? <p className="muted">Loading products…</p> : null}
        {products && products.length === 0 ? (
          <div className="empty"><p>No products in this view yet.</p></div>
        ) : null}
        {products && products.length > 0 ? (
          <div className="grid">{products.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        ) : null}
      </div>
    </section>
  );
}
