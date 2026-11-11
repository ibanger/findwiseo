import { Link } from 'react-router-dom';

export default function About() {
  return (
    <section className="section">
      <div className="container narrow prose">
        <p className="eyebrow">About</p>
        <h1>About findwiseo</h1>
        <p>findwiseo is a shopping intelligence platform. It helps people compare products, follow price history and find verified deals, so they can decide with better information.</p>
        <h2>Our principles</h2>
        <ul>
          <li>Show only data we can source and verify.</li>
          <li>Never invent products, prices, reviews or coupons.</li>
          <li>Keep recommendations transparent about where information comes from.</li>
        </ul>
        <p><Link to="/contact">Contact us</Link> with questions.</p>
      </div>
    </section>
  );
}
