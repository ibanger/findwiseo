import { useSearchParams } from 'react-router-dom';
import { formatDate } from '../lib.js';
import { useData } from '../useData.js';

export default function Audit() {
  const [params, setParams] = useSearchParams();
  const offset = Number(params.get('offset') || 0);
  const { data, error } = useData('/audit', { offset, limit: 100 });
  return (
    <section>
      <h1>Audit log</h1>
      <p className="muted">Every admin sign-in and change. Entries cannot be edited or deleted from the panel.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {data && !data.items.length ? <p className="empty">No entries yet.</p> : null}
      {data && data.items.length ? (
        <>
          <table tabIndex={0}>
            <thead><tr><th scope="col">When</th><th scope="col">Admin</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Details</th></tr></thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}>
                  <td>{formatDate(e.createdAt)}</td>
                  <td>{e.adminEmail || 'System / removed admin'}</td>
                  <td><code>{e.action}</code></td>
                  <td>{e.targetType ? `${e.targetType} #${e.targetId}` : '—'}</td>
                  <td className="clip"><code>{e.details ? JSON.stringify(e.details) : ''}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
          <nav className="pager" aria-label="Pages">
            <button className="btn btn--ghost" disabled={offset === 0} onClick={() => setParams(offset > 100 ? { offset: String(offset - 100) } : {})}>Newer</button>
            <button className="btn btn--ghost" disabled={data.items.length < 100} onClick={() => setParams({ offset: String(offset + 100) })}>Older</button>
          </nav>
        </>
      ) : null}
    </section>
  );
}
