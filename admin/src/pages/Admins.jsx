import { useState } from 'react';
import { api, formatDate } from '../lib.js';
import { useData } from '../useData.js';

const EMPTY = { email: '', displayName: '', role: 'support_agent', password: '' };

export default function Admins({ admin }) {
  const admins = useData('/admins');
  const roles = useData('/roles');
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState({ type: '', text: '' });
  const roleLabel = (r) => roles.data?.roles.find((x) => x.name === r)?.label || r;

  const act = async (fn, ok) => {
    setMessage({ type: '', text: '' });
    try { await fn(); setMessage({ type: 'notice', text: ok }); admins.reload(); } catch (e) { setMessage({ type: 'error', text: e.message }); }
  };

  return (
    <section>
      <h1>Admins</h1>
      <p className="muted">
        Only super admins see this page. Nobody can change their own role or status, and there is always at least one active super
        admin. Any change signs that admin out.
      </p>
      {message.text ? <p className={message.type} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p> : null}
      {admins.data ? (
        <table tabIndex={0}>
          <thead><tr><th scope="col">Admin</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Last sign-in</th><th scope="col">Change</th></tr></thead>
          <tbody>
            {admins.data.items.map((a) => (
              <tr key={a.id}>
                <td>{a.displayName}<br /><span className="muted">{a.email}</span></td>
                <td>
                  {a.id === admin.id ? roleLabel(a.role) : (
                    <select aria-label={`Role for ${a.email}`} value={a.role} onChange={(e) => act(() => api(`/admins/${a.id}`, { method: 'PATCH', body: { role: e.target.value } }), 'Role changed.')}>
                      {roles.data?.roles.map((r) => <option key={r.name} value={r.name}>{r.label}</option>)}
                    </select>
                  )}
                </td>
                <td>{a.isActive ? 'Active' : 'Deactivated'}</td>
                <td>{formatDate(a.lastLoginAt)}</td>
                <td>{a.id === admin.id ? <span className="muted">You</span> : (
                  <button className="btn btn--ghost btn--small" onClick={() => act(() => api(`/admins/${a.id}`, { method: 'PATCH', body: { isActive: !a.isActive } }), a.isActive ? 'Deactivated.' : 'Reactivated.')}>
                    {a.isActive ? 'Deactivate' : 'Reactivate'}
                  </button>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <form className="panel stack" onSubmit={(e) => { e.preventDefault(); act(async () => { await api('/admins', { method: 'POST', body: form }); setForm(EMPTY); }, 'Admin created. Share the password with them privately, never by email or chat.'); }}>
        <h2>Add an admin</h2>
        <label htmlFor="a-email">Email</label>
        <input id="a-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        <label htmlFor="a-name">Name</label>
        <input id="a-name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required maxLength={120} />
        <label htmlFor="a-role">Role</label>
        <select id="a-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          {roles.data?.roles.map((r) => <option key={r.name} value={r.name}>{r.label}</option>)}
        </select>
        <label htmlFor="a-pass">Initial password (12–72 characters)</label>
        <input id="a-pass" type="password" autoComplete="new-password" minLength={12} maxLength={72} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        <div><button className="btn" type="submit">Create admin</button></div>
      </form>

      {roles.data ? (
        <>
          <h2>What each role can do</h2>
          <table tabIndex={0}>
            <thead><tr><th scope="col">Role</th><th scope="col">Permissions</th></tr></thead>
            <tbody>{roles.data.roles.map((r) => <tr key={r.name}><td>{r.label}</td><td>{r.permissions.join(', ')}</td></tr>)}</tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}
