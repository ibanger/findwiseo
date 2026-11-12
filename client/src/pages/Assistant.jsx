import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice, formatCheckedAt, toMinorUnits, MARKET_CURRENCY } from '../lib/api.js';

const EXAMPLES = [
  'Which wireless headphones are in stock under ₹5,000?',
  'Compare the cheapest two kettles you have.',
  'Has the price of this product dropped in the last 90 days?',
];
const MAX_HISTORY_TURNS = 8;

// AI shopping assistant. Answers come from the findwiseo catalogue only; product cards show prices from the
// database, not from the AI text. The conversation lives in this page only and is not stored.
export default function Assistant() {
  const [status, setStatus] = useState(null);
  const [question, setQuestion] = useState('');
  const [budget, setBudget] = useState('');
  const [turns, setTurns] = useState([]); // { role: 'user' | 'assistant', text, products?, verified? }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    api('/api/assistant/status').then(setStatus).catch(() => setStatus({ configured: false }));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [turns]);

  const ask = async (text) => {
    const q = text.trim();
    if (q.length < 3 || busy) return;
    const budgetMinor = budget ? toMinorUnits(budget) : undefined;
    if (budget && budgetMinor === null) {
      setError('Enter the budget as a number, for example 25000.');
      return;
    }
    setError('');
    setBusy(true);
    const lastAnswer = [...turns].reverse().find((t) => t.role === 'assistant');
    const history = turns.slice(-MAX_HISTORY_TURNS).map((t) => ({ role: t.role, text: t.text.slice(0, 2000) }));
    setTurns((prev) => [...prev, { role: 'user', text: q }]);
    setQuestion('');
    try {
      const data = await api('/api/assistant/query', {
        method: 'POST',
        body: {
          question: q,
          budget: budgetMinor,
          history,
          contextProductIds: lastAnswer?.products?.map((p) => p.id).slice(0, 4) ?? [],
        },
      });
      setTurns((prev) => [...prev, { role: 'assistant', text: data.text || '', products: data.products || [], verified: data.verified !== false }]);
    } catch (err) {
      setError(err.message);
      setTurns((prev) => prev.slice(0, -1)); // the question was not answered: give it back for editing
      setQuestion(q);
    } finally {
      setBusy(false);
    }
  };

  const configured = status?.configured;

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">AI shopping assistant</p>
        <h1>Ask before you buy</h1>
        <p>
          The assistant answers only from findwiseo's catalogue: products, current retailer offers, stored specifications and
          recorded price history. It does not invent products, prices, discounts or reviews. Always confirm the price on the
          retailer's site before you buy.
        </p>

        {status && !configured ? (
          <div className="card narrow">
            <h3>Assistant not connected yet</h3>
            <p style={{ margin: 0 }}>The AI connection has not been switched on for this site. Search and compare work as usual.</p>
          </div>
        ) : null}

        <div className="chat" aria-live="polite">
          {turns.length === 0 && configured ? (
            <div className="stack">
              <p className="muted" style={{ margin: 0 }}>Try one of these:</p>
              <div className="row">
                {EXAMPLES.map((e) => <button key={e} type="button" className="badge" onClick={() => ask(e)} disabled={busy}>{e}</button>)}
              </div>
            </div>
          ) : null}
          {turns.map((t, i) => (
            <div key={i} className={`chat__turn chat__turn--${t.role}`}>
              <p className="chat__who">{t.role === 'user' ? 'You' : 'findwiseo assistant'}</p>
              <p className={t.role === 'assistant' && !t.verified ? 'notice' : ''} style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{t.text}</p>
              {t.products?.length ? (
                <ul className="chat__products">
                  {t.products.map((p) => (
                    <li key={p.id} className="card">
                      {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" width="160" height="120" /> : null}
                      <Link to={`/product/${p.slug}`}><strong>{p.name}</strong></Link>
                      {p.brand ? <span className="muted" style={{ fontSize: '0.85rem' }}>{p.brand}</span> : null}
                      {p.bestOffer ? (
                        <span>
                          <span className="price">{formatPrice(p.bestOffer.priceCents, p.bestOffer.currency)}</span>
                          <span className="muted" style={{ fontSize: '0.8rem' }}> at {p.bestOffer.retailer}, checked {formatCheckedAt(p.bestOffer.priceCheckedAt)}</span>
                        </span>
                      ) : <span className="muted">No current in-stock offer</span>}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
          {busy ? <p className="muted">Checking the catalogue…</p> : null}
          <div ref={endRef} />
        </div>

        <form className="card stack" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
          <div className="field">
            <label htmlFor="question">{turns.length ? 'Ask a follow-up question' : 'Your question'}</label>
            <textarea id="question" className="textarea" value={question} onChange={(e) => setQuestion(e.target.value)} required minLength={3} maxLength={1000}
              placeholder="e.g. Which laptop under my budget has the most RAM?" disabled={!configured} />
          </div>
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="budget">Budget ({MARKET_CURRENCY}, optional)</label>
            <input id="budget" className="input" type="number" min="1" step="1" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} disabled={!configured} />
          </div>
          <div className="row">
            <button className="btn" type="submit" disabled={!configured || busy || question.trim().length < 3}>{busy ? 'Asking…' : 'Ask assistant'}</button>
            {turns.length ? <button className="btn btn--ghost" type="button" onClick={() => { setTurns([]); setError(''); }} disabled={busy}>New conversation</button> : null}
          </div>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <p className="muted" style={{ fontSize: '0.8rem', margin: 0 }}>
            Your question and our product data are sent to Google Gemini to write the answer. Do not include personal information.
            See the <Link to="/privacy">privacy policy</Link>.
          </p>
        </form>
      </div>
    </section>
  );
}
