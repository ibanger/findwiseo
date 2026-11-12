import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, formatDate } from '../lib.js';
import { useData } from '../useData.js';
import Pager from './Pager.jsx';

const VERIFICATION = { unverified: 'Awaiting review', verified: 'Verified', rejected: 'Rejected (hidden)' };

export default function Coupons({ admin }) {
  const [params, setParams] = useSearchParams();
  const verification = params.get('verification') || '';
  const state = params.get('state') || '';
  const q = params.get('q') || '';
  const offset = Number(params.get('offset') || 0);
  const { data, error, loading, reload } = useData('/coupons', { verification, state, q, offset, limit: 50 });
  const [actionError, setActionError] = useState('');
  const canWrite = admin.permissions.includes('coupons.write');
  const set = (key, value) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); next.delete('offset'); setParams(next); };

  const setStatus = async (id, verificationStatus) => {
    setActionError('');
    try { await api(`/coupons/${id}`, { method: 'PATCH', body: { verificationStatus } }); reload(); } catch (e) { setActionError(e.message); }
  };

  return (
    <section>
      <h1>Coupons and deals</h1>
      <p className="muted">
        Verify a coupon only after checking it on the retailer's site. Verified coupons show a "Verified" label on the public Deals
        page. Rejected coupons are hidden. If the network changes a verified coupon, it goes back to awaiting review.
      </p>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); set('q', new FormData(e.currentTarget).get('q')); }}>
        <label>Review
          <select value={verification} onChange={(e) => set('verification', e.target.value)}>
            <option value="">All</option>
            {Object.entries(VERIFICATION).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>State
          <select value={state} onChange={(e) => set('state', e.target.value)}>
            <option value="">All</option><option value="live">Live</option><option value="expired">Expired</option><option value="withdrawn">Withdrawn by network</option>
          </select>
        </label>
        <label>Search<input name="q" defaultValue={q} placeholder="Code, text or retailer" /></label>
        <button className="btn btn--ghost" type="submit">Search</button>
      </form>
      {error || actionError ? <p className="error" role="alert">{error || actionError}</p> : null}
      {loading && !data ? <p className="muted">Loading…</p> : null}
      {data && !data.items.length ? <p className="empty">No coupons match. Coupons arrive from the Cuelinks offer sync.</p> : null}
      {data && data.items.length ? (
        <>
          <table tabIndex={0}>
            <thead><tr><th scope="col">Retailer</th><th scope="col">Offer</th><th scope="col">Code</th><th scope="col">Expires</th><th scope="col">State</th><th scope="col">Review</th>{canWrite ? <th scope="col">Action</th> : null}</tr></thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id}>
                  <td>{c.retailerName}<br /><span className="muted">{c.source || 'manual'}</span></td>
                  <td className="clip">{c.discountText ? <strong>{c.discountText}</strong> : null} {c.description}</td>
                  <td><code>{c.code || '—'}</code></td>
                  <td>{formatDate(c.expiresAt)}</td>
                  <td>{!c.isActive ? 'Withdrawn' : c.expired ? 'Expired' : 'Live'}</td>
                  <td>{VERIFICATION[c.verificationStatus]}{c.verifiedBy ? <><br /><span className="muted">{c.verifiedBy}</span></> : null}</td>
                  {canWrite ? (
                    <td className="row">
                      {c.verificationStatus !== 'verified' ? <button className="btn btn--small" onClick={() => setStatus(c.id, 'verified')}>Verify</button> : null}
                      {c.verificationStatus !== 'rejected' ? <button className="btn btn--ghost btn--small" onClick={() => setStatus(c.id, 'rejected')}>Reject</button> : null}
                      {c.verificationStatus !== 'unverified' ? <button className="btn btn--ghost btn--small" onClick={() => setStatus(c.id, 'unverified')}>Reset</button> : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          <Pager total={data.total} offset={offset} limit={50} />
        </>
      ) : null}
    </section>
  );
}
