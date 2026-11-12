import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { refresh } = useAuth();
  const [state, setState] = useState({ status: 'working', text: '' });
  const sent = useRef(false); // one-time tokens: never submit twice (React StrictMode runs effects twice in development)

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (!token) {
      setState({ status: 'error', text: 'This link is missing its token. Open the link from the email again.' });
      return;
    }
    api('/api/auth/verify-email', { method: 'POST', body: { token } })
      .then(() => { setState({ status: 'done', text: 'Your email address is confirmed. Price alerts will now be emailed to you.' }); refresh(); })
      .catch((e) => setState({ status: 'error', text: e.message }));
  }, [token, refresh]);

  return (
    <section className="section">
      <div className="container narrow stack">
        <p className="eyebrow">Account</p>
        <h1>Confirm your email</h1>
        {state.status === 'working' ? <p className="muted">Confirming…</p> : null}
        {state.status === 'done' ? <p className="notice" role="status">{state.text}</p> : null}
        {state.status === 'error' ? <p className="error" role="alert">{state.text}</p> : null}
        <p><Link to="/profile">Go to your profile</Link></p>
      </div>
    </section>
  );
}
