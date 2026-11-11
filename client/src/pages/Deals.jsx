import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function Deals() {
  const [coupons, setCoupons] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    api('/api/deals').then((d) => setCoupons(d.coupons)).catch((e) => setError(e.message));
  }, []);

  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setCopied('');
    }
  };

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">Deals and coupons</p>
        <h1>Active deals</h1>
        <p>Only active, unexpired coupons from our retailers appear here.</p>
        {error ? <p className="error">{error}</p> : null}
        {coupons === null && !error ? <p className="muted">Loading deals…</p> : null}
        {coupons && coupons.length === 0 ? (
          <div className="empty"><p>No active coupons right now. Check back soon.</p></div>
        ) : null}
        {coupons && coupons.length > 0 ? (
          <div className="grid">
            {coupons.map((c) => (
              <article key={c.id} className="card">
                <span className="badge">{c.retailer.name}</span>
                <h3>{c.discountText || c.description}</h3>
                <p>{c.description}</p>
                {c.expiresAt ? <p className="muted" style={{ fontSize: '0.85rem' }}>Expires {new Date(c.expiresAt).toLocaleDateString()}</p> : null}
                <div className="row" style={{ marginTop: 'auto' }}>
                  {c.code ? (
                    <button className="btn btn--ghost btn--small" onClick={() => copy(c.code)}>
                      {copied === c.code ? 'Copied' : `Copy code ${c.code}`}
                    </button>
                  ) : null}
                  {c.retailer.websiteUrl ? (
                    <a className="btn btn--small" href={c.retailer.websiteUrl} target="_blank" rel="noopener noreferrer">Visit retailer</a>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
