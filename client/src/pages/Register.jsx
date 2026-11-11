import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext.jsx';
import GoogleButton from '../components/GoogleButton.jsx';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ displayName: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (values.password !== values.confirm) return setError('Passwords do not match.');
    if (values.password.length < 8) return setError('Password must be at least 8 characters.');
    setBusy(true);
    try {
      await register({ displayName: values.displayName, email: values.email, password: values.password });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="container narrow">
        <p className="eyebrow">Create account</p>
        <h1>Join findwiseo</h1>
        <div className="card stack">
          <GoogleButton returnTo="/dashboard" label="Sign up with Google" />
          <form className="stack" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="name">Display name</label>
            <input id="name" className="input" autoComplete="name" value={values.displayName} onChange={change('displayName')} required />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" type="email" autoComplete="email" value={values.email} onChange={change('email')} required />
          </div>
          <div className="field">
            <label htmlFor="password">Password (8 or more characters)</label>
            <input id="password" className="input" type="password" autoComplete="new-password" value={values.password} onChange={change('password')} required />
          </div>
          <div className="field">
            <label htmlFor="confirm">Confirm password</label>
            <input id="confirm" className="input" type="password" autoComplete="new-password" value={values.confirm} onChange={change('confirm')} required />
          </div>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
          </form>
        </div>
        <p style={{ marginTop: '1rem' }}>Already have an account? <Link to="/login">Log in</Link></p>
      </div>
    </section>
  );
}
