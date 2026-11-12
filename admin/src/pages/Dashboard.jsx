import { Link } from 'react-router-dom';
import { formatCount, formatMoney } from '../lib.js';
import { useData } from '../useData.js';

function Stat({ label, value, note, to }) {
  const body = (
    <>
      <p className="stat__label">{label}</p>
      <p className="stat__value">{value}</p>
      {note ? <p className="stat__note">{note}</p> : null}
    </>
  );
  return to ? <Link className="stat" to={to}>{body}</Link> : <div className="stat">{body}</div>;
}

export default function Dashboard({ admin }) {
  const { data, error, loading } = useData('/dashboard');
  const has = (p) => admin.permissions.includes(p);
  return (
    <section>
      <h1>Dashboard</h1>
      <p className="muted">Counts straight from the database. Nothing here is estimated.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {loading && !data ? <p className="muted">Loading…</p> : null}
      {data ? (
        <>
          <h2>Support</h2>
          <div className="stats">
            <Stat label="Open tickets" value={formatCount(data.support.open)} to={has('tickets.read') ? '/tickets?status=open' : undefined} />
            <Stat label="Open grievances, privacy and legal" value={formatCount(data.support.openGrievances)} to={has('tickets.read') ? '/tickets?topic=grievance' : undefined} />
          </div>
          <h2>Customers</h2>
          <div className="stats">
            <Stat label="Accounts" value={formatCount(data.users.total)} note={`${formatCount(data.users.verified)} with confirmed email`} />
            <Stat label="New in 30 days" value={formatCount(data.users.new30d)} />
            <Stat label="Suspended" value={formatCount(data.users.suspended)} />
            <Stat label="Signed-in users who clicked an offer (30 days)" value={formatCount(data.clicks.signedInUsers30d)} />
          </div>
          <h2>Catalogue</h2>
          <div className="stats">
            <Stat label="Products" value={formatCount(data.catalogue.products)} />
            <Stat label="Active retailers" value={formatCount(data.catalogue.retailers)} />
            <Stat label="Offers" value={formatCount(data.catalogue.offers)} note={`${formatCount(data.catalogue.freshOffers)} checked in the last ${data.catalogue.offerMaxAgeHours} h`} />
          </div>
          <h2>Coupons and clicks</h2>
          <div className="stats">
            <Stat label="Live coupons and deals" value={formatCount(data.coupons.live)} />
            <Stat label="Awaiting review" value={formatCount(data.coupons.unverified)} to={has('coupons.read') ? '/coupons' : undefined} />
            <Stat label="Verified" value={formatCount(data.coupons.verified)} />
            <Stat label="Offer clicks (30 days)" value={formatCount(data.clicks.last30d)} />
          </div>
          <h2>Commission reported by the affiliate network</h2>
          {data.transactions.length ? (
            <table tabIndex={0}>
              <thead><tr><th scope="col">Status</th><th scope="col">Transactions</th><th scope="col">Commission</th></tr></thead>
              <tbody>
                {data.transactions.map((t) => (
                  <tr key={`${t.status}-${t.currency}`}><td>{t.status}</td><td>{formatCount(t.count)}</td><td>{formatMoney(t.commissionCents, t.currency)}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">No transactions have been reported by the network yet.</p>}
        </>
      ) : null}
    </section>
  );
}
