import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext.jsx';
import GoogleButton, { googleErrorMessage } from '../components/GoogleButton.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [params] = useSearchParams();
  const [error, setError] = useState(() => googleErrorMessage(params.get('error')));
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
      navigate(location.state?.from || '/dashboard', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="container narrow">
        <p className="eyebrow">Log in</p>
        <h1>Welcome back</h1>
        <div className="card stack" style={{ marginBottom: '1rem' }}>
          <GoogleButton returnTo={location.state?.from || '/dashboard'} />
          <form className="stack" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
          </form>
        </div>
        <p style={{ marginTop: '1rem' }}><Link to="/forgot-password">Forgot your password?</Link></p>
        <p>New here? <Link to="/register">Create an account</Link></p>
      </div>
    </section>
  );
}
