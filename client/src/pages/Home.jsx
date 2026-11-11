import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function Home() {
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    api('/api/categories').then((d) => setCategories(d.categories)).catch(() => {});
  }, []);

  return (
    <>
      <section className="hero">
        <div className="container">
          <p className="eyebrow">Shopping intelligence</p>
          <h1>Shop smarter.<br />Decide better.</h1>
          <p>Compare products side by side, follow price history and find verified deals in one place.</p>
          <div className="row">
            <Link to="/search" className="btn">Search products</Link>
            <Link to="/discover" className="btn btn--ghost">Browse categories</Link>
          </div>
        </div>
      </section>

      <section className="section section--alt">
        <div className="container stack">
          <p className="eyebrow">Categories</p>
          <h2>Start with a category</h2>
          {categories.length === 0 ? (
            <div className="empty"><p>Categories will appear here once the catalogue is loaded.</p></div>
          ) : (
            <div className="grid">
              {categories.slice(0, 8).map((c) => (
                <Link key={c.id} to={`/discover/${c.slug}`} className="card" style={{ textDecoration: 'none' }}>
                  <h3>{c.name}</h3>
                  <span className="muted" style={{ fontSize: '0.875rem' }}>{c.productCount} products</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <div className="card"><h3>Compare</h3><p>Lay specifications and retailer prices side by side.</p><Link to="/compare">Open comparison</Link></div>
          <div className="card"><h3>Deals and coupons</h3><p>Active coupons from our retailers, with expiry dates.</p><Link to="/deals">See deals</Link></div>
          <div className="card"><h3>Price tracking</h3><p>Set a target price and see price history over time.</p><Link to="/price-tracking">Track prices</Link></div>
          <div className="card"><h3>AI assistant</h3><p>Ask a shopping question. Answers come only from our data.</p><Link to="/assistant">Ask the assistant</Link></div>
        </div>
      </section>
    </>
  );
}
