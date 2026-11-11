import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { useMarket } from '../lib/MarketContext.jsx';

const DISPLAY_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

export default function Profile() {
  const { user, setUser, refresh } = useAuth();
  const { markets, setCountry, setDisplayCurrency } = useMarket();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [prefs, setPrefs] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const hasPassword = user?.hasPassword !== false;
  const [busy, setBusy] = useState('');

  useEffect(() => {
    api('/api/preferences').then((d) => setPrefs(d.preferences)).catch(() => setPrefs({ currency: 'INR', country: 'IN', emailNotifications: true }));
  }, []);

  const run = async (name, fn) => {
    setError('');
    setMessage('');
    setBusy(name);
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const saveProfile = (e) => {
    e.preventDefault();
    run('profile', async () => {
      const data = await api('/api/auth/profile', { method: 'PATCH', body: { displayName } });
      setUser(data.user);
      setMessage('Profile saved.');
    });
  };

  const savePrefs = (e) => {
    e.preventDefault();
    run('prefs', async () => {
      const data = await api('/api/preferences', { method: 'PUT', body: prefs });
      setPrefs(data.preferences);
      setCountry(data.preferences.country);
      setDisplayCurrency(data.preferences.currency);
      setMessage('Preferences saved.');
    });
  };

  const resend = () => run('resend', async () => {
    const data = await api('/api/auth/resend-verification', { method: 'POST' });
    if (data.alreadyVerified) await refresh();
    setMessage(data.alreadyVerified ? 'Your email address is already confirmed.' : `We sent a new confirmation link to ${user.email}.`);
  });

  const exportData = () => run('export', async () => {
    const data = await api('/api/account/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'findwiseo-account-data.json';
    a.click();
    URL.revokeObjectURL(url);
    setMessage('Your data has been downloaded.');
  });

  const deleteAccount = (e) => {
    e.preventDefault();
    if (!window.confirm('Delete your account permanently? Your wishlist, price alerts and preferences will be removed. This cannot be undone.')) return;
    run('delete', async () => {
      await api('/api/account', { method: 'DELETE', body: hasPassword ? { password: deletePassword } : { confirm: deleteConfirm } });
      setUser(null);
      navigate('/', { replace: true });
    });
  };

  return (
    <section className="section">
      <div className="container narrow stack">
        <p className="eyebrow">Profile</p>
        <h1>Your profile</h1>

        {user && !user.emailVerified ? (
          <div className="card stack" role="status">
            <strong>Please confirm your email address.</strong>
            <p style={{ margin: 0 }}>Price alerts are only emailed to confirmed addresses. Check your inbox for the link we sent to {user.email}.</p>
            <div><button className="btn btn--ghost btn--small" onClick={resend} disabled={busy === 'resend'}>Send a new link</button></div>
          </div>
        ) : null}

        <form className="card stack" onSubmit={saveProfile}>
          <div className="field">
            <label htmlFor="dn">Display name</label>
            <input id="dn" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={120} />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" value={user?.email || ''} disabled />
          </div>
          <div><button className="btn" type="submit" disabled={busy === 'profile'}>Save profile</button></div>
          {user?.googleLinked ? <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>Google sign-in is linked to this account.</p> : null}
          {!hasPassword ? (
            <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
              This account has no password. To also sign in with a password, use <a href="/forgot-password">Forgot password</a> with this email address.
            </p>
          ) : null}
        </form>

        {prefs ? (
          <form className="card stack" onSubmit={savePrefs}>
            <h3>Preferences</h3>
            <div className="field">
              <label htmlFor="country">Shopping country</label>
              <select id="country" className="select" value={prefs.country} onChange={(e) => setPrefs({ ...prefs, country: e.target.value })}>
                {markets.map((m) => <option key={m.code} value={m.code}>{m.name} ({m.currency})</option>)}
              </select>
              <span className="muted" style={{ fontSize: '0.85rem' }}>You see retailers that sell to this country, in their own currency.</span>
            </div>
            <div className="field">
              <label htmlFor="currency">Also show estimates in</label>
              <select id="currency" className="select" value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value })}>
                {DISPLAY_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <span className="muted" style={{ fontSize: '0.85rem' }}>Estimates use European Central Bank reference rates and are labelled "est.". They are not prices.</span>
            </div>
            <label className="checkbox">
              <input type="checkbox" checked={prefs.emailNotifications} onChange={(e) => setPrefs({ ...prefs, emailNotifications: e.target.checked })} />
              Email me about price alerts
            </label>
            <div><button className="btn" type="submit" disabled={busy === 'prefs'}>Save preferences</button></div>
          </form>
        ) : null}

        <div className="card stack">
          <h3>Your data</h3>
          <p style={{ margin: 0 }}>Download everything findwiseo holds about your account, as a JSON file.</p>
          <div><button className="btn btn--ghost" onClick={exportData} disabled={busy === 'export'}>Download my data</button></div>
        </div>

        <form className="card stack" onSubmit={deleteAccount}>
          <h3>Delete account</h3>
          <p style={{ margin: 0 }}>Permanently deletes your account, wishlist, price alerts and preferences, and signs you out everywhere.</p>
          {hasPassword ? (
            <div className="field">
              <label htmlFor="delete-password">Confirm with your password</label>
              <input id="delete-password" className="input" type="password" autoComplete="current-password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} required />
            </div>
          ) : (
            <div className="field">
              <label htmlFor="delete-confirm">Type DELETE to confirm</label>
              <input id="delete-confirm" className="input" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} required autoComplete="off" />
              <span className="muted" style={{ fontSize: '0.85rem' }}>Your account signs in with Google. For your security, this works within 15 minutes of signing in.</span>
            </div>
          )}
          <div><button className="btn" type="submit" disabled={busy === 'delete' || (hasPassword ? !deletePassword : deleteConfirm !== 'DELETE')}>Delete my account</button></div>
        </form>

        {message ? <p className="notice" role="status">{message}</p> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
      </div>
    </section>
  );
}
