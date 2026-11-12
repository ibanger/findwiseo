import { Link } from 'react-router-dom';
import { CompanyIdentity } from '../components/LegalDraft.jsx';
import { BRAND, LEGAL_NAME } from '../lib/company.js';

const CAPABILITIES = [
  { title: 'Discover', text: 'Browse a catalogue organised by category, built only from retailers and networks we are authorised to use.', to: '/discover' },
  { title: 'Compare', text: 'Put products side by side: specifications, retailer offers and the best current price.', to: '/compare' },
  { title: 'Track prices', text: 'See how a price has moved over time, and set an alert for the price you want to pay.', to: '/price-tracking' },
  { title: 'Find deals', text: 'Active coupons and deals from retailers and affiliate partners, with their expiry dates.', to: '/deals' },
  { title: 'Ask the assistant', text: 'Ask a shopping question in plain words. Answers use only catalogue data, checked before they are shown.', to: '/assistant' },
];

export default function About() {
  return (
    <>
      <section className="section">
        <div className="container narrow prose">
          <p className="eyebrow">About us</p>
          <h1>Shopping intelligence, without the noise</h1>
          <p className="legal__summary">
            {BRAND} helps people in India research what to buy. We bring product details, retailer prices, price history and
            deals together in one place, so you can compare them and decide with better information.
          </p>

          <h2>Our mission</h2>
          <p>
            Shopping online means checking many sites, each with a different price and story. Our mission is to make that
            research faster and more honest: to show what we know, where it came from and when it was last checked, and to leave
            out what we cannot verify.
          </p>

          <h2>Our principles</h2>
          <ul>
            <li>Show only data we can source and verify.</li>
            <li>Never invent products, prices, reviews or coupons.</li>
            <li>Show when each price was last checked, and hide prices that are out of date.</li>
            <li>Be open about how we earn money. See the <Link to="/affiliate-disclosure">Affiliate Disclosure</Link>.</li>
          </ul>
        </div>
      </section>

      <section className="section section--white" aria-labelledby="capabilities-title">
        <div className="container">
          <h2 id="capabilities-title" className="about-cap__title">What you can do with {BRAND}</h2>
          <ul className="about-cap" role="list">
            {CAPABILITIES.map((c) => (
              <li key={c.title} className="about-cap__item">
                <h3><Link to={c.to}>{c.title}</Link></h3>
                <p>{c.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="container narrow prose">
          <h2 style={{ marginTop: 0 }}>Who runs {BRAND}</h2>
          <p>
            {BRAND} is a brand of {LEGAL_NAME}, a private limited company incorporated in India. {BRAND} is not a separate
            company: {LEGAL_NAME} operates the website and is responsible for it.
          </p>
          <CompanyIdentity />
          <p>
            Questions or feedback? <Link to="/contact">Contact us</Link>. For complaints, privacy requests and legal notices, see{' '}
            <Link to="/grievance">Grievance &amp; legal contact</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
