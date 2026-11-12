// Shown on every legal page. Makes clear the text is a draft and must not be relied on until reviewed.
export default function LegalDraft({ title, children }) {
  return (
    <section className="section">
      <div className="container narrow prose">
        <p className="eyebrow">Legal</p>
        <h1>{title}</h1>
        <div className="card legal-note" role="note" style={{ marginBottom: '1.5rem' }}>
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
  return <mark className="placeholder-mark">[{children}]</mark>;
}
