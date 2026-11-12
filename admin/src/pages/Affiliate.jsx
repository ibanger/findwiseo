import { useState } from 'react';
import { formatCount, formatDate, formatMoney } from '../lib.js';
import { useData } from '../useData.js';

export default function Affiliate() {
  const [days, setDays] = useState(30);
  const { data, error, loading } = useData('/affiliate', { days });
  const max = data ? Math.max(1, ...data.clicksByDay.map((d) => d.clicks)) : 1;

  return (
    <section>
      <h1>Affiliate activity</h1>
      <p className="muted">Clicks are recorded by FINDWISEO. Transactions and commission are only what the network has reported (API or postback).</p>
      <label className="filters">Period
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>365 days</option>
        </select>
      </label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {loading && !data ? <p className="muted">Loading…</p> : null}
      {data ? (
        <>
          <h2>Offer clicks per day</h2>
          {data.clicksByDay.length ? (
            <table className="bars" tabIndex={0}>
              <thead><tr><th scope="col">Day</th><th scope="col">Clicks</th></tr></thead>
              <tbody>
                {data.clicksByDay.map((d) => (
                  <tr key={String(d.day)}>
                    <td>{new Date(d.day).toLocaleDateString('en-IN')}</td>
                    <td><span className="bar" style={{ width: `${(d.clicks / max) * 100}%` }} aria-hidden="true" />{formatCount(d.clicks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">No clicks in this period.</p>}

          <h2>Top retailers by clicks</h2>
          {data.topRetailers.length ? (
            <table tabIndex={0}><thead><tr><th scope="col">Retailer</th><th scope="col">Clicks</th></tr></thead>
              <tbody>{data.topRetailers.map((r) => <tr key={r.name}><td>{r.name}</td><td>{formatCount(r.clicks)}</td></tr>)}</tbody></table>
          ) : <p className="empty">No clicks in this period.</p>}

          <h2>Reported transactions</h2>
          {data.transactions.length ? (
            <table tabIndex={0}><thead><tr><th scope="col">Status</th><th scope="col">Count</th><th scope="col">Sales</th><th scope="col">Commission</th></tr></thead>
              <tbody>{data.transactions.map((t) => (
                <tr key={`${t.status}-${t.currency}`}><td>{t.status}</td><td>{formatCount(t.count)}</td><td>{formatMoney(t.saleCents, t.currency)}</td><td>{formatMoney(t.commissionCents, t.currency)}</td></tr>
              ))}</tbody></table>
          ) : <p className="empty">The network has not reported any transactions in this period.</p>}

          <h2>Latest transactions</h2>
          {data.recent.length ? (
            <table tabIndex={0}><thead><tr><th scope="col">Date</th><th scope="col">Campaign</th><th scope="col">Status</th><th scope="col">Commission</th><th scope="col">Matched to a click</th><th scope="col">Received via</th></tr></thead>
              <tbody>{data.recent.map((t) => (
                <tr key={t.id}><td>{t.transactionDate ? new Date(t.transactionDate).toLocaleDateString('en-IN') : '—'}</td><td>{t.campaignName || '—'}</td><td>{t.status}</td>
                  <td>{formatMoney(t.commissionCents, t.currency)}</td><td>{t.attributed ? 'Yes' : 'No'}</td><td>{t.receivedVia} · {formatDate(t.syncedAt)}</td></tr>
              ))}</tbody></table>
          ) : <p className="empty">None yet.</p>}
        </>
      ) : null}
    </section>
  );
}
