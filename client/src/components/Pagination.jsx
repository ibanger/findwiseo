// Previous / next pagination with the current position announced to screen readers.
export default function Pagination({ page, total, pageSize, onPage }) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;
  return (
    <nav className="row" aria-label="Pagination" style={{ justifyContent: 'center', marginTop: '1.5rem' }}>
      <button className="btn btn--ghost btn--small" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="muted" aria-live="polite">Page {page} of {totalPages}</span>
      <button className="btn btn--ghost btn--small" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}
