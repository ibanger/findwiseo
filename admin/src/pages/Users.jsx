import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, formatCount, formatDate } from '../lib.js';
import { useData } from '../useData.js';
import Pager from './Pager.jsx';

export default function Users({ admin }) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const status = params.get('status') || '';
  const offset = Number(params.get('offset') || 0);
  const { data, error, loading, reload } = useData('/users', { q, status, offset, limit: 50 });
  const [actionError, setActionError] = useState('');
  const canChange = admin.permissions.includes('users.status');
  const set = (key, value) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); next.delete('offset'); setParams(next); };

  const change = async (user, next) => {
    const verb = next === 'suspended' ? 'Suspend' : 'Reactivate';
    if (!window.confirm(`${verb} ${user.email}?${next === 'suspended' ? ' They will be signed out everywhere and cannot sign in.' : ''}`)) return;
    setActionError('');
    try { await api(`/users/${user.id}/status`, { method: 'PATCH', body: { status: next } }); reload(); } catch (e) { setActionError(e.message); }
  };

  return (
    <section>
      <h1>Customers</h1>
      <p className="muted">
        Customer accounts. Customers download or delete their own data from their profile; deletion requests sent through the
        contact form appear under Support &amp; grievances.
      </p>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); set('q', new FormData(e.currentTarget).get('q')); }}>
        <label>Search<input name="q" defaultValue={q} placeholder="Email or name" /></label>
        <label>Status
          <select value={status} onChange={(e) => set('status', e.target.value)}>
            <option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select>
        </label>
        <button className="btn btn--ghost" type="submit">Search</button>
      </form>
      {error || actionError ? <p className="error" role="alert">{error || actionError}</p> : null}
      {loading && !data ? <p className="muted">Loading…</p> : null}
      {data && !data.items.length ? <p className="empty">No accounts match.</p> : null}
      {data && data.items.length ? (
        <>
          <table tabIndex={0}>
            <thead><tr><th scope="col">#</th><th scope="col">Account</th><th scope="col">Created</th><th scope="col">Sign-in</th><th scope="col">Wishlist</th><th scope="col">Alerts</th><th scope="col">Status</th>{canChange ? <th scope="col">Action</th> : null}</tr></thead>
            <tbody>
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td>{u.displayName}<br /><span className="muted">{u.email}{u.emailVerified ? '' : ' (unconfirmed)'}</span></td>
                  <td>{formatDate(u.createdAt)}</td>
                  <td>{u.googleLinked ? 'Google linked' : 'Email'}</td>
                  <td>{formatCount(u.wishlistCount)}</td>
                  <td>{formatCount(u.alertCount)}</td>
                  <td>{u.status === 'suspended' ? <strong>Suspended</strong> : 'Active'}</td>
                  {canChange ? (
                    <td>{u.status === 'suspended'
                      ? <button className="btn btn--ghost btn--small" onClick={() => change(u, 'active')}>Reactivate</button>
                      : <button className="btn btn--ghost btn--small" onClick={() => change(u, 'suspended')}>Suspend</button>}</td>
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
