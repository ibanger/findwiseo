import { BRAND, COUNTRY, LEGAL_NAME, LEGAL_UPDATED, publishedFacts } from '../lib/company.js';

// Layout for the legal pages: title, revision date, review notice, an "On this page" list and the text.
// `sections` is [{ id, label }] matching the ids of the page's <h2> headings.
export default function LegalDraft({ title, eyebrow = 'Legal', summary, sections = [], children }) {
  return (
    <section className="section">
      <div className="container legal">
        <header className="legal__head">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          {summary ? <p className="legal__summary">{summary}</p> : null}
          <p className="legal__meta">Last updated {LEGAL_UPDATED} · {BRAND} is operated by {LEGAL_NAME}</p>
        </header>

        <div className="legal__body">
          {sections.length ? (
            <nav className="legal__toc" aria-label="On this page">
              <p className="legal__toc-title">On this page</p>
              <ol>
                {sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.label}</a></li>)}
              </ol>
            </nav>
          ) : null}

          <article className="prose legal__text">
            <div className="legal-note" role="note">
              <strong>Under legal review.</strong> This text describes how {BRAND} works today. It has not yet been reviewed by
              a lawyer and may change after that review.
            </div>
            {children}
          </article>
        </div>
      </div>
    </section>
  );
}

// Section heading that the "On this page" list can link to.
export function LegalSection({ id, title, children }) {
  return (
    <section aria-labelledby={id} className="legal__section">
      <h2 id={id} tabIndex={-1}>{title}</h2>
      {children}
    </section>
  );
}

// The operator's identity, showing only registry details that have been verified.
export function CompanyIdentity({ compact = false }) {
  const facts = publishedFacts();
  return (
    <dl className={compact ? 'company-id company-id--compact' : 'company-id'}>
      <div><dt>Operator</dt><dd>{LEGAL_NAME}</dd></div>
      <div><dt>Brand</dt><dd>{BRAND}, operated by {LEGAL_NAME} (not a separate company)</dd></div>
      <div><dt>Incorporated in</dt><dd>{COUNTRY}</dd></div>
      {facts.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
    </dl>
  );
}
