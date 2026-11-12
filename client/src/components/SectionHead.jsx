import { Link } from 'react-router-dom';

// Editorial section heading: eyebrow, display title, optional introduction and an optional link on the right.
export default function SectionHead({ eyebrow, title, intro, linkTo, linkLabel, id }) {
  return (
    <div className="section-head">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h2 id={id}>{title}</h2>
        {intro ? <p>{intro}</p> : null}
      </div>
      {linkTo ? <Link className="section-head__link" to={linkTo}>{linkLabel}</Link> : null}
    </div>
  );
}
