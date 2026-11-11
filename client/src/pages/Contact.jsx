import { useState } from 'react';
import { api } from '../lib/api.js';

export default function Contact() {
  const [values, setValues] = useState({ name: '', email: '', message: '' });
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  const change = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setStatus({ type: '', text: '' });
    try {
      const data = await api('/api/contact', { method: 'POST', body: values });
      setStatus({ type: 'notice', text: data.message });
      setValues({ name: '', email: '', message: '' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="container narrow stack">
        <p className="eyebrow">Contact</p>
        <h1>Get in touch</h1>
        <p>Questions, partnerships or feedback. We read every message.</p>
        <form className="card stack" onSubmit={submit}>
          <div className="field">
            <label htmlFor="cname">Name</label>
            <input id="cname" className="input" value={values.name} onChange={change('name')} required maxLength={120} />
          </div>
          <div className="field">
            <label htmlFor="cemail">Email</label>
            <input id="cemail" className="input" type="email" value={values.email} onChange={change('email')} required />
          </div>
          <div className="field">
            <label htmlFor="cmsg">Message</label>
            <textarea id="cmsg" className="textarea" value={values.message} onChange={change('message')} required minLength={10} maxLength={3000} />
          </div>
          <div><button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button></div>
          {status.text ? <p className={status.type === 'error' ? 'error' : 'notice'} role="status">{status.text}</p> : null}
        </form>
      </div>
    </section>
  );
}
