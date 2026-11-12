import { Link, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api, formatPrice } from '../lib/api.js';
import { useMarket } from '../lib/MarketContext.jsx';
import { useAuth } from '../lib/AuthContext.jsx';
import { EDITORIAL_COLLECTIONS, activeCollections, collectionQuery } from '../lib/editorial.js';
import ProductCard from '../components/ProductCard.jsx';
import PriceEstimate from '../components/PriceEstimate.jsx';
import SectionHead from '../components/SectionHead.jsx';

// Editorial homepage. Every section is filled from the live catalogue (real products, prices, retailer images and
// coupons) and is left out when its query returns nothing. Nothing on this page is invented.
const search = (query) => api('/api/products/search', { query }).then((d) => d.items || []).catch(() => []);

function useHomeData(country, currency) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let live = true;
    const market = { country, currency };
    const curated = activeCollections(EDITORIAL_COLLECTIONS, 'collection');
    const seasonal = activeCollections(EDITORIAL_COLLECTIONS, 'seasonal');
    const fill = (list) => Promise.all(list.map(async (c) => ({ ...c, items: await search({ ...collectionQuery(c), ...market, inStock: 'true', pageSize: 4 }) })));
    Promise.all([
      search({ ...market, inStock: 'true', pageSize: 24 }),
      search({ ...market, inStock: 'true', sort: 'price_asc', pageSize: 4 }),
      api('/api/categories').then((d) => d.categories || []).catch(() => []),
      api('/api/deals').then((d) => d.coupons || []).catch(() => []),
      fill(curated),
      fill(seasonal),
    ]).then(([featured, value, categories, coupons, collections, seasonalEdits]) => {
      if (live) setData({ featured, value, categories, coupons, collections, seasonalEdits });
    });
    return () => { live = false; };
  }, [country, currency]);
  return data;
}

function Masthead() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e) => {
    e.preventDefault();
    navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search');
  };
  return (
    <section className="masthead">
      <div className="container masthead__grid">
        <div>
          <p className="eyebrow">The shopping intelligence edit</p>
          <h1>Shop smarter. <em>Decide better.</em></h1>
        </div>
        <div className="masthead__aside">
          <p className="lede">Considered products, real prices from authorised retailers, and the history behind every price, in one place.</p>
          <form className="search-bar" role="search" onSubmit={submit}>
            <label htmlFor="home-search" className="visually-hidden">Search products</label>
            <input id="home-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products, brands or categories" autoComplete="off" />
            <button className="btn" type="submit">Search</button>
          </form>
          <nav className="masthead__links" aria-label="Explore">
            <Link to="/discover">Browse categories</Link>
            <Link to="/compare">Compare products</Link>
            <Link to="/deals">Today's offers</Link>
          </nav>
        </div>
      </div>
    </section>
  );
}

function Featured({ items }) {
  const withImages = items.filter((p) => p.imageUrl);
  if (items.length === 0) return null;
  // A lead story needs real retailer photography; without it the section is a plain grid.
  const lead = withImages[0];
  const rest = (lead ? items.filter((p) => p.id !== lead.id) : items).slice(0, lead ? 4 : 8);
  return (
    <section className="section" aria-labelledby="featured-title">
      <div className="container">
        <SectionHead id="featured-title" eyebrow="Featured discoveries" title="On the edit this week" intro="In-stock products from the catalogue, shown with the images and prices our retailers supply." linkTo="/search?inStock=true" linkLabel="See everything in stock" />
        {lead ? (
          <div className="feature">
            <Link to={`/product/${lead.slug}`} className="feature__lead">
              <div className="feature__lead-media">
                <img src={lead.imageUrl} alt="" decoding="async" referrerPolicy="no-referrer" width="640" height="512" />
              </div>
              <div className="feature__lead-body">
                {lead.brand ? <span className="product-card__brand">{lead.brand}</span> : null}
                <h3>{lead.name}</h3>
                {lead.bestPriceCents !== null ? (
                  <p className="price">From {formatPrice(lead.bestPriceCents, lead.currency)}<PriceEstimate cents={lead.bestPriceCents} currency={lead.currency} /></p>
                ) : null}
                <p className="muted" style={{ fontSize: '0.875rem' }}>{lead.offerCount} {lead.offerCount === 1 ? 'retailer offer' : 'retailer offers'} compared</p>
              </div>
            </Link>
            {rest.length ? <div className="feature__list">{rest.map((p) => <ProductCard key={p.id} product={p} />)}</div> : null}
          </div>
        ) : (
          <div className="grid">{rest.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        )}
      </div>
    </section>
  );
}

function ProductRow({ id, eyebrow, title, intro, items, linkTo, linkLabel, alt }) {
  if (!items.length) return null;
  return (
    <section className={`section${alt ? ' section--alt' : ''}`} aria-labelledby={id}>
      <div className="container">
        <SectionHead id={id} eyebrow={eyebrow} title={title} intro={intro} linkTo={linkTo} linkLabel={linkLabel} />
        <div className="grid">{items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      </div>
    </section>
  );
}

function PopularCategories({ categories }) {
  const popular = categories.filter((c) => c.productCount > 0).sort((a, b) => b.productCount - a.productCount).slice(0, 8);
  if (!popular.length) return null;
  return (
    <section className="section section--white" aria-labelledby="categories-title">
      <div className="container">
        <SectionHead id="categories-title" eyebrow="Popular categories" title="Where shoppers start" intro="Categories with the most products in the catalogue right now." linkTo="/discover" linkLabel="All categories" />
        <ol className="category-index">
          {popular.map((c, i) => (
            <li key={c.id}>
              <Link to={`/discover/${c.slug}`}>
                <span className="category-index__num">{String(i + 1).padStart(2, '0')}</span>
                <span className="category-index__name">{c.name}</span>
                <span className="category-index__count">{c.productCount} {c.productCount === 1 ? 'product' : 'products'}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Offers({ coupons }) {
  if (!coupons.length) return null;
  return (
    <section className="section" aria-labelledby="offers-title">
      <div className="container">
        <SectionHead id="offers-title" eyebrow="Special offers" title="Offers worth knowing" intro="Active coupons and deals from our retailers and affiliate partners, with their expiry dates. We may earn a commission when you use them." linkTo="/deals" linkLabel="All offers" />
        <div className="offer-strip">
          {coupons.slice(0, 3).map((c) => (
            <article key={c.id} className="offer-card">
              <div className="row" style={{ gap: '0.4rem' }}>
                <span className="badge badge--offer">{c.offerType === 'coupon' ? 'Coupon' : 'Deal'}</span>
                <span className="badge">{c.retailer.name}</span>
              </div>
              <h3>{c.discountText ? <span className="offer-text">{c.discountText}</span> : c.description}</h3>
              {c.discountText ? <p>{c.description}</p> : null}
              {c.expiresAt ? <p className="offer-text" style={{ fontSize: '0.85rem' }}>Expires {new Date(c.expiresAt).toLocaleDateString()}</p> : null}
              <p><Link to="/deals">View offer details</Link></p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Pillars() {
  const items = [
    ['Compare', 'Specifications and retailer prices, side by side, for up to four products.', '/compare', 'Open comparison'],
    ['Track', 'Price history as recorded from retailer data, and an email when a price reaches your target.', '/price-tracking', 'Track a price'],
    ['Ask', 'A shopping assistant that answers only from our catalogue data, and says so when it does not know.', '/assistant', 'Ask the assistant'],
  ];
  return (
    <section className="section section--alt" aria-labelledby="how-title">
      <div className="container">
        <SectionHead id="how-title" eyebrow="How findwiseo works" title="Intelligence, not noise" />
        <div className="pillars">
          {items.map(([title, text, to, label], i) => (
            <div key={title} className="pillar">
              <span className="pillar__num">No. {i + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
              <Link to={to}>{label}</Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const { country, currency } = useMarket();
  const { user } = useAuth();
  const data = useHomeData(country, currency);
  const catalogueEmpty = data && !data.featured.length && !data.value.length;

  return (
    <>
      <Masthead />
      {data === null ? <p className="container muted" style={{ paddingTop: '2rem' }}>Loading the edit…</p> : null}
      {data ? (
        <>
          <Featured items={data.featured} />
          {catalogueEmpty ? (
            <section className="section"><div className="container"><div className="empty"><p>Products will appear here as soon as our authorised retailer feeds are connected.</p></div></div></section>
          ) : null}
          <PopularCategories categories={data.categories} />
          <ProductRow id="value-title" eyebrow="Best value finds" title="The lowest prices, in stock" intro="The lowest current in-stock prices in the catalogue for your market." items={data.value} linkTo="/search?sort=price_asc&inStock=true" linkLabel="See more" />
          {data.collections.filter((c) => c.items.length).map((c) => (
            <ProductRow key={c.id} id={`collection-${c.id}`} eyebrow="Curated collection" title={c.title} intro={c.dek} items={c.items} alt />
          ))}
          {data.seasonalEdits.filter((c) => c.items.length).map((c) => (
            <ProductRow key={c.id} id={`seasonal-${c.id}`} eyebrow="Seasonal edit" title={c.title} intro={c.dek} items={c.items} />
          ))}
          <Offers coupons={data.coupons} />
        </>
      ) : null}
      <Pillars />
      <section className="section">
        <div className="container">
          <div className="closing">
            <p className="eyebrow" style={{ color: '#e7dccd' }}>Your account</p>
            <h2>Keep a wishlist. Know when the price is right.</h2>
            <p>Save products, follow their price history and get an email when a price reaches your target.</p>
            {user
              ? <Link to="/wishlist" className="btn btn--light">Open your wishlist</Link>
              : <Link to="/register" className="btn btn--light">Create a free account</Link>}
          </div>
        </div>
      </section>
    </>
  );
}
