import { formatCount, formatDate } from '../lib.js';
import { useData } from '../useData.js';

const LABELS = {
  cuelinksApi: 'Cuelinks API key',
  cuelinksPostback: 'Cuelinks postback secret',
  googleSignIn: 'Google sign-in',
  geminiAssistant: 'Gemini assistant',
  email: 'Email sending (Resend SMTP)',
  contactInbox: 'Contact inbox (CONTACT_INBOX)',
};

export default function Integrations() {
  const { data, error } = useData('/integrations');
  return (
    <section>
      <h1>Integrations</h1>
      <p className="muted">Whether each integration is configured on this server. Keys and secrets are never shown here. Configured does not mean tested: see docs/VERIFICATION.md.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {data ? (
        <>
          <table tabIndex={0}>
            <thead><tr><th scope="col">Integration</th><th scope="col">Configured</th></tr></thead>
            <tbody>
              {Object.entries(LABELS).map(([key, label]) => (
                <tr key={key}><td>{label}</td><td>{data.configured[key] ? 'Yes' : <strong>No</strong>}</td></tr>
              ))}
              <tr><td>Mail transport</td><td><code>{data.configured.mailTransport}</code></td></tr>
            </tbody>
          </table>
          <h2>Sync state</h2>
          {data.syncState.length ? (
            <table tabIndex={0}><thead><tr><th scope="col">Name</th><th scope="col">Value</th><th scope="col">Updated</th></tr></thead>
              <tbody>{data.syncState.map((s) => <tr key={s.name}><td>{s.name}</td><td><code>{s.value}</code></td><td>{formatDate(s.updatedAt)}</td></tr>)}</tbody></table>
          ) : <p className="empty">No sync has run yet.</p>}
          <h2>Recent catalogue imports</h2>
          {data.recentImports.length ? (
            <table tabIndex={0}><thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Rows read / written</th><th scope="col">Errors</th><th scope="col">Started</th><th scope="col">Finished</th></tr></thead>
              <tbody>{data.recentImports.map((r, i) => (
                <tr key={i}><td>{r.sourceName}<br /><span className="muted">{r.sourceType}</span></td><td>{r.status}</td><td>{formatCount(r.rowsRead)} / {formatCount(r.rowsWritten)}</td><td>{formatCount(r.errors)}</td><td>{formatDate(r.startedAt)}</td><td>{formatDate(r.finishedAt)}</td></tr>
              ))}</tbody></table>
          ) : <p className="empty">No imports have run yet.</p>}
        </>
      ) : null}
    </section>
  );
}
