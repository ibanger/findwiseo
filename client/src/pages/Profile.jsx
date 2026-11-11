import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';

export default function Profile() {
  const { user, setUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [prefs, setPrefs] = useState({ currency: 'INR', country: 'IN', emailNotifications: true });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/preferences').then((d) => setPrefs(d.preferences)).catch(() => {});
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const data = await api('/api/auth/profile', { method: 'PATCH', body: { displayName } });
      setUser(data.user);
      setMessage('Profile saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const savePrefs = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const data = await api('/api/preferences', { method: 'PUT', body: prefs });
      setPrefs(data.preferences);
      setMessage('Preferences saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="section">
      <div className="container narrow stack">
        <p className="eyebrow">Profile</p>
        <h1>Your profile</h1>

        <form className="card stack" onSubmit={saveProfile}>
          <div className="field">
            <label htmlFor="dn">Display name</label>
            <input id="dn" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={120} />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" value={user?.email || ''} disabled />
          </div>
          <div><button className="btn" type="submit">Save profile</button></div>
        </form>

        <form className="card stack" onSubmit={savePrefs}>
          <h3>Preferences</h3>
          <div className="field">
            <label htmlFor="currency">Currency</label>
            <select id="currency" className="select" value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value })}>
              <option value="INR">INR (Indian rupee)</option>
              <option value="USD">USD (US dollar)</option>
              <option value="EUR">EUR (Euro)</option>
              <option value="GBP">GBP (Pound sterling)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="country">Country</label>
            <select id="country" className="select" value={prefs.country} onChange={(e) => setPrefs({ ...prefs, country: e.target.value })}>
              <option value="IN">India</option>
              <option value="US">United States</option>
              <option value="GB">United Kingdom</option>
            </select>
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={prefs.emailNotifications} onChange={(e) => setPrefs({ ...prefs, emailNotifications: e.target.checked })} />
            Email me about price alerts
          </label>
          <div><button className="btn" type="submit">Save preferences</button></div>
        </form>

        {message ? <p className="notice" role="status">{message}</p> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
      </div>
    </section>
  );
}
