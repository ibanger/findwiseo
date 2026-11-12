import { useState } from 'react';
import { api } from '../lib.js';

export default function Login({ onSignedIn, problem }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { admin } = await api('/auth/login', { method: 'POST', body: { email, password } });
      setPassword('');
      onSignedIn(admin);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <form className="panel stack" onSubmit={submit} aria-labelledby="login-title">
        <p className="brand">FINDWISEO <span>Admin</span></p>
        <h1 id="login-title">Sign in</h1>
        <p className="muted">For the FINDWISEO operations team. Customer accounts cannot sign in here.</p>
        {problem ? <p className="error" role="alert">{problem}</p> : null}
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </form>
    </main>
  );
}
