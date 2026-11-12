import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { CompanyIdentity } from '../components/LegalDraft.jsx';
import { BRAND } from '../lib/company.js';
import { CONTACT_TOPICS, MESSAGE_LIMIT, initialTopic, topicPrefix } from '../lib/contactTopics.js';


export default function Contact() {
  const [params] = useSearchParams();
  const [values, setValues] = useState({ name: '', email: '', topic: initialTopic(params.get('topic')), message: '' });
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  const change = (key) => (e) => setValues({ ...values, [key]: e.target.value });
  const maxMessage = MESSAGE_LIMIT - topicPrefix(values.topic).length;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setStatus({ type: '', text: '' });
    try {
      const body = { name: values.name, email: values.email, message: topicPrefix(values.topic) + values.message };
      const data = await api('/api/contact', { method: 'POST', body });
      setStatus({ type: 'notice', text: data.message });
      setValues({ ...values, name: '', email: '', message: '' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="container contact">
        <div className="stack">
          <p className="eyebrow">Contact us</p>
          <h1>Get in touch</h1>
          <p>Questions, feedback, partnership enquiries, privacy requests or complaints: choose a topic and send us a message.</p>
          <form className="card stack" onSubmit={submit}>
            <div className="field">
              <label htmlFor="cname">Name</label>
              <input id="cname" className="input" autoComplete="name" value={values.name} onChange={change('name')} required maxLength={120} />
            </div>
            <div className="field">
              <label htmlFor="cemail">Email</label>
              <input id="cemail" className="input" type="email" autoComplete="email" value={values.email} onChange={change('email')} required />
            </div>
            <div className="field">
              <label htmlFor="ctopic">Topic</label>
              <select id="ctopic" className="select" value={values.topic} onChange={change('topic')}>
                {CONTACT_TOPICS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cmsg">Message</label>
              <textarea id="cmsg" className="textarea" value={values.message} onChange={change('message')} required minLength={10} maxLength={maxMessage} />
            </div>
            <div><button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button></div>
            {status.text ? <p className={status.type === 'error' ? 'error' : 'notice'} role="status">{status.text}</p> : null}
          </form>
        </div>

        <aside className="contact__aside" aria-labelledby="company-title">
          <h2 id="company-title">Company</h2>
          <CompanyIdentity compact />
          <h2>Other help</h2>
          <ul>
            <li>Order, delivery or refund questions go to the retailer you bought from. {BRAND} does not sell products.</li>
            <li>Complaints, privacy requests and legal notices: see <Link to="/grievance">Grievance &amp; legal contact</Link>.</li>
          </ul>
        </aside>
      </div>
    </section>
  );
}
