import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, formatDate, TICKET_STATUS_LABELS, TOPIC_LABELS } from '../lib.js';
import { useData } from '../useData.js';
import Pager from './Pager.jsx';

export default function Tickets() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const topic = params.get('topic') || '';
  const offset = Number(params.get('offset') || 0);
  const { data, error, loading } = useData('/tickets', { status, topic, offset, limit: 50 });
  const set = (key) => (e) => { const next = new URLSearchParams(params); if (e.target.value) next.set(key, e.target.value); else next.delete(key); next.delete('offset'); setParams(next); };

  return (
    <section>
      <h1>Support &amp; grievances</h1>
      <p className="muted">Messages from the contact form. Privacy requests, grievances and legal notices are tagged by topic.</p>
      <div className="filters">
        <label>Status
          <select value={status} onChange={set('status')}>
            <option value="">All</option>
            {Object.entries(TICKET_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Topic
          <select value={topic} onChange={set('topic')}>
            <option value="">All</option>
            {Object.entries(TOPIC_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {loading && !data ? <p className="muted">Loading…</p> : null}
      {data && !data.items.length ? <p className="empty">No tickets match these filters.</p> : null}
      {data && data.items.length ? (
        <>
          <table tabIndex={0}>
            <thead><tr><th scope="col">#</th><th scope="col">Received</th><th scope="col">Topic</th><th scope="col">From</th><th scope="col">Message</th><th scope="col">Status</th><th scope="col">Assigned</th></tr></thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id}>
                  <td><Link to={`/tickets/${t.id}`}>#{t.id}</Link></td>
                  <td>{formatDate(t.createdAt)}</td>
                  <td><span className={`tag tag--${t.topic}`}>{TOPIC_LABELS[t.topic]}</span></td>
                  <td>{t.name}<br /><span className="muted">{t.email}</span></td>
                  <td className="clip">{t.preview}</td>
                  <td>{TICKET_STATUS_LABELS[t.status]}</td>
                  <td>{t.assignedAdminName || '—'}</td>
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

export function TicketDetail({ admin }) {
  const { id } = useParams();
  const { data, error, reload } = useData(`/tickets/${id}`);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const canWrite = admin.permissions.includes('tickets.write');

  const run = async (fn) => {
    setBusy(true);
    setActionError('');
    try { await fn(); reload(); } catch (e) { setActionError(e.message); } finally { setBusy(false); }
  };

  if (error) return <section><p className="error" role="alert">{error}</p><Link to="/tickets">Back to tickets</Link></section>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <section>
      <p><Link to="/tickets">← All tickets</Link></p>
      <h1>Ticket #{data.id}: {TOPIC_LABELS[data.topic]}</h1>
      <dl className="facts">
        <div><dt>From</dt><dd>{data.name} &lt;{data.email}&gt;{data.userId ? ` · customer #${data.userId}` : ' · not signed in'}</dd></div>
        <div><dt>Received</dt><dd>{formatDate(data.createdAt)}</dd></div>
        <div><dt>Status</dt><dd>{TICKET_STATUS_LABELS[data.status]}{data.resolvedAt ? ` (${formatDate(data.resolvedAt)})` : ''}</dd></div>
        <div><dt>Assigned to</dt><dd>{data.assignedAdminName || 'Nobody'}</dd></div>
      </dl>
      <h2>Message</h2>
      <pre className="message">{data.message}</pre>
      <p className="muted">Reply from your support mailbox to {data.email}. Replies are not sent from this panel.</p>

      {canWrite ? (
        <div className="panel stack">
          <h2>Update</h2>
          <div className="row">
            {Object.entries(TICKET_STATUS_LABELS).filter(([v]) => v !== data.status).map(([v, l]) => (
              <button key={v} className="btn btn--ghost" disabled={busy} onClick={() => run(() => api(`/tickets/${id}`, { method: 'PATCH', body: { status: v } }))}>Mark {l.toLowerCase()}</button>
            ))}
            {data.assignedAdminId !== admin.id ? (
              <button className="btn btn--ghost" disabled={busy} onClick={() => run(() => api(`/tickets/${id}`, { method: 'PATCH', body: { assignedAdminId: admin.id } }))}>Assign to me</button>
            ) : null}
          </div>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await api(`/tickets/${id}/notes`, { method: 'POST', body: { note } }); setNote(''); }); }}>
            <label htmlFor="note">Internal note (never shown to the sender)</label>
            <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} required maxLength={5000} rows={4} />
            <div><button className="btn" type="submit" disabled={busy || !note.trim()}>Add note</button></div>
          </form>
          {actionError ? <p className="error" role="alert">{actionError}</p> : null}
        </div>
      ) : null}

      <h2>Notes</h2>
      {data.notes.length ? (
        <ol className="notes">
          {data.notes.map((n) => <li key={n.id}><p className="muted">{n.adminName || 'Former admin'} · {formatDate(n.createdAt)}</p><p>{n.note}</p></li>)}
        </ol>
      ) : <p className="empty">No notes yet.</p>}
    </section>
  );
}
