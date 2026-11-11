// Shown on every legal page. Makes clear the text is a draft and must not be relied on until reviewed.
export default function LegalDraft({ title, children }) {
  return (
    <section className="section">
      <div className="container narrow prose">
        <p className="eyebrow">Legal</p>
        <h1>{title}</h1>
        <div className="card" role="note" style={{ marginBottom: '1.5rem', borderColor: '#111' }}>
          <strong>Draft pending legal review.</strong>
          <p style={{ margin: '0.4rem 0 0' }}>
            This text is a working draft from BLACKORIGINX PRIVATE LIMITED. It has not been reviewed by counsel and must not be
            treated as final. Items in [square brackets] are placeholders for information not yet supplied.
          </p>
        </div>
        {children}
      </div>
    </section>
  );
}

// Placeholders are visibly marked so they cannot be published by accident.
export function Placeholder({ children }) {
  return <mark style={{ background: '#111', color: '#fff', padding: '0 0.25rem', borderRadius: 4 }}>[{children}]</mark>;
}
