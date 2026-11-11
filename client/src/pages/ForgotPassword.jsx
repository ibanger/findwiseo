import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const data = await api('/api/auth/forgot-password', { method: 'POST', body: { email } });
      setStatus({ type: 'notice', text: data.message });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="container narrow">
        <p className="eyebrow">Account</p>
        <h1>Reset your password</h1>
        <form className="card stack" onSubmit={submit}>
          <p style={{ margin: 0 }}>Enter the email address of your account. If it has an account, we will send a link to choose a new password. The link works for 1 hour.</p>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          {status.text ? <p className={status.type} role="status">{status.text}</p> : null}
        </form>
        <p style={{ marginTop: '1rem' }}><Link to="/login">Back to log in</Link></p>
      </div>
    </section>
  );
}
