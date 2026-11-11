import { useEffect, useState } from 'react';
import { api, toMinorUnits, MARKET_CURRENCY } from '../lib/api.js';

// Interface for the AI shopping assistant. Answers appear only once the AI provider is connected.
export default function Assistant() {
  const [status, setStatus] = useState(null);
  const [question, setQuestion] = useState('');
  const [budget, setBudget] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    api('/api/assistant/status').then(setStatus).catch(() => setStatus({ configured: false }));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    setAnswer(null);
    const budgetMinor = budget ? toMinorUnits(budget) : undefined;
    if (budget && budgetMinor === null) {
      setBusy(false);
      return setMessage('Enter the budget as a number, for example 25000.');
    }
    try {
      const data = await api('/api/assistant/query', {
        method: 'POST',
        body: { question, budget: budgetMinor },
      });
      // The provider contract returns { text, productIds }. Show the text exactly as returned.
      setAnswer(data && typeof data.text === 'string' ? data : { text: '' });
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  const capabilities = [
    'Product recommendations',
    'Product comparisons',
    'Budget-based discovery',
    'Alternative product suggestions',
    'Product review analysis',
  ];

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">AI shopping assistant</p>
        <h1>Ask before you buy</h1>
        <p>The assistant will answer from findwiseo's product data only. It will not invent products, prices or reviews.</p>

        <p className="eyebrow">Planned capabilities</p>
        <ul className="row" style={{ listStyle: 'none', padding: 0 }}>
          {capabilities.map((c) => <li key={c} className="badge">{c}</li>)}
        </ul>

        {status && !status.configured ? (
          <div className="card narrow">
            <h3>Assistant not connected yet</h3>
            <p style={{ margin: 0 }}>The AI connection is part of a later phase. This page is ready for it.</p>
          </div>
        ) : null}

        <form className="card narrow stack" onSubmit={submit}>
          <div className="field">
            <label htmlFor="question">Your question</label>
            <textarea id="question" className="textarea" value={question} onChange={(e) => setQuestion(e.target.value)} required minLength={3} maxLength={1000} placeholder="e.g. Which laptop under my budget has the longest battery life?" />
          </div>
          <div className="field">
            <label htmlFor="budget">Budget ({MARKET_CURRENCY}, optional)</label>
            <input id="budget" className="input" type="number" min="1" step="1" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </div>
          <div>
            <button className="btn" type="submit" disabled={busy || !question.trim()}>{busy ? 'Sending…' : 'Ask assistant'}</button>
          </div>
          {message ? <p className="error" role="alert">{message}</p> : null}
        </form>

        <div aria-live="polite">
          {answer ? (
            <article className="card narrow stack">
              <h2 style={{ fontSize: '1.25rem', margin: 0 }}>Answer</h2>
              {answer.text
                ? <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{answer.text}</p>
                : <p className="muted" style={{ margin: 0 }}>The assistant returned no answer. Try rephrasing your question.</p>}
            </article>
          ) : null}
        </div>
      </div>
    </section>
  );
}
