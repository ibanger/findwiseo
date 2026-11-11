import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';

// Opened from the link in a price alert email. A button (not an automatic request) confirms the choice, so link
// scanners in mail systems cannot unsubscribe someone by visiting the page.
export default function Unsubscribe() {
  const [params] = useSearchParams();
  const u = params.get('u') || '';
  const t = params.get('t') || '';
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      await api('/api/notifications/unsubscribe', { method: 'POST', body: { u, t } });
      setStatus({ type: 'notice', text: 'Done. You will not receive price alert emails any more. You can turn them back on in your profile.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="container narrow stack">
        <p className="eyebrow">Email preferences</p>
        <h1>Stop price alert emails</h1>
        {!u || !t ? <p className="error" role="alert">This link is incomplete. Open the link from the email again.</p> : null}
        {u && t && status.type !== 'notice' ? <div><button className="btn" onClick={confirm} disabled={busy}>{busy ? 'Saving…' : 'Stop price alert emails'}</button></div> : null}
        {status.text ? <p className={status.type} role="status">{status.text}</p> : null}
      </div>
    </section>
  );
}
