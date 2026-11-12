import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { setUser } = useAuth();
  const [values, setValues] = useState({ password: '', confirm: '' });
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (values.password !== values.confirm) return setStatus({ type: 'error', text: 'Passwords do not match.' });
    if (values.password.length < 8) return setStatus({ type: 'error', text: 'Password must be at least 8 characters.' });
    setBusy(true);
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: { token, password: values.password } });
      setUser(null); // every session, including this one, was signed out
      setDone(true);
      setStatus({ type: 'notice', text: 'Your password has been changed and you have been signed out everywhere. Log in with your new password.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <section className="section">
      <div className="container narrow">
        <p className="eyebrow">Account</p>
        <h1>Choose a new password</h1>
        {!token ? <p className="error" role="alert">This link is missing its token. Open the link from the email again.</p> : null}
        {token && !done ? (
          <form className="card stack" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="password">New password</label>
              <input id="password" className="input" type="password" autoComplete="new-password" value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} required minLength={8} />
            </div>
            <div className="field">
              <label htmlFor="confirm">Confirm new password</label>
              <input id="confirm" className="input" type="password" autoComplete="new-password" value={values.confirm} onChange={(e) => setValues({ ...values, confirm: e.target.value })} required />
            </div>
            <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
          </form>
        ) : null}
        {status.text ? <p className={status.type} role="status">{status.text}</p> : null}
        {done ? <p><Link className="btn" to="/login">Log in</Link></p> : null}
      </div>
    </section>
  );
}
