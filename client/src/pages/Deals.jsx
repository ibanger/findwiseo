import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';

// Only http(s) links are rendered, whatever the database holds.
const isWebLink = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);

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
        <p>Only active, unexpired coupons and deals from our retailers and affiliate partners appear here. Offers marked Verified were checked by the FINDWISEO team; the rest are shown as the network supplies them. We may earn a commission when you use them. <Link to="/affiliate-disclosure">Affiliate disclosure</Link>.</p>
        {error ? <p className="error">{error}</p> : null}
        {coupons === null && !error ? <p className="muted">Loading deals…</p> : null}
        {coupons && coupons.length === 0 ? (
          <div className="empty"><p>No active coupons right now. Check back soon.</p></div>
        ) : null}
        {coupons && coupons.length > 0 ? (
          <div className="grid">
            {coupons.map((c) => (
              <article key={c.id} className="card">
                <div className="row" style={{ gap: '0.4rem' }}>
                  <span className="badge badge--offer">{c.offerType === 'coupon' ? 'Coupon' : 'Deal'}</span>
                  <span className="badge">{c.retailer.name}</span>
                  {c.verified ? <span className="badge badge--verified" title="Checked by the FINDWISEO team">Verified</span> : null}
                </div>
                <h3>{c.discountText ? <span className="offer-text">{c.discountText}</span> : c.description}</h3>
                <p>{c.description}</p>
                {c.expiresAt ? <p className="offer-text" style={{ fontSize: '0.85rem' }}>Expires {new Date(c.expiresAt).toLocaleDateString()}</p> : null}
                <div className="row" style={{ marginTop: 'auto' }}>
                  {c.code ? (
                    <button className="btn btn--ghost btn--small" onClick={() => copy(c.code)}>
                      {copied === c.code ? 'Copied' : `Copy code ${c.code}`}
                    </button>
                  ) : null}
                  {isWebLink(c.trackingUrl) ? (
                    // Affiliate link supplied by the network for this offer.
                    <a className="btn btn--small" href={c.trackingUrl} target="_blank" rel="sponsored noopener noreferrer">
                      {c.offerType === 'coupon' ? 'Use at retailer' : 'Get deal'}
                    </a>
                  ) : isWebLink(c.retailer.websiteUrl) ? (
                    <a className="btn btn--small" href={c.retailer.websiteUrl} target="_blank" rel="noopener noreferrer">Visit retailer</a>
                  ) : null}
                </div>
                {isWebLink(c.trackingUrl) ? <p className="muted" style={{ fontSize: '0.75rem', margin: 0 }}>Affiliate link</p> : null}
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
