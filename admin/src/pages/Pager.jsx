import { useSearchParams } from 'react-router-dom';

export default function Pager({ total, offset, limit }) {
  const [params, setParams] = useSearchParams();
  if (!total || total <= limit) return total ? <p className="muted">{total} in total</p> : null;
  const go = (next) => { const p = new URLSearchParams(params); if (next) p.set('offset', String(next)); else p.delete('offset'); setParams(p); };
  return (
    <nav className="pager" aria-label="Pages">
      <button className="btn btn--ghost" disabled={offset === 0} onClick={() => go(Math.max(offset - limit, 0))}>Previous</button>
      <span>{offset + 1}–{Math.min(offset + limit, total)} of {total}</span>
      <button className="btn btn--ghost" disabled={offset + limit >= total} onClick={() => go(offset + limit)}>Next</button>
    </nav>
  );
}
