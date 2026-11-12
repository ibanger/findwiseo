import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext.jsx';
import { getRouteMeta, setPageMeta } from '../lib/seo.js';
import { BRAND, LEGAL_NAME, TAGLINE, publishedFact } from '../lib/company.js';
import ErrorBoundary from './ErrorBoundary.jsx';
import MarketSelector from './MarketSelector.jsx';

export function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="FINDWISEO home">
      findwiseo
    </Link>
  );
}

function Header() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // Ignore network errors here; the local session state is cleared by logout().
    }
  };

  return (
    <header className="site-header">
      <div className="container">
        <Wordmark />
        <button className="nav-toggle" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen((v) => !v)}>
          Menu
        </button>
        <nav id="main-nav" className={`nav ${open ? 'open' : ''}`} aria-label="Main">
          <NavLink to="/discover">Discover</NavLink>
          <NavLink to="/search">Search</NavLink>
          <NavLink to="/compare">Compare</NavLink>
          <NavLink to="/deals">Deals</NavLink>
          <NavLink to="/price-tracking">Price tracking</NavLink>
          <NavLink to="/assistant">Assistant</NavLink>
          <MarketSelector />
          {user ? (
            <>
              <NavLink to="/wishlist">Wishlist</NavLink>
              <NavLink to="/dashboard">Dashboard</NavLink>
              <button className="btn btn--ghost btn--small" onClick={handleLogout}>Log out</button>
            </>
          ) : (
            <>
              <NavLink to="/login">Log in</NavLink>
              <Link to="/register" className="btn btn--small">Sign up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  const cin = publishedFact('cin');
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="site-footer__grid">
          <div className="site-footer__brand">
            <Wordmark />
            <p>{TAGLINE}</p>
          </div>
          <nav aria-labelledby="footer-company">
            <p id="footer-company" className="site-footer__heading">Company</p>
            <ul>
              <li><Link to="/about">About Us</Link></li>
              <li><Link to="/contact">Contact Us</Link></li>
              <li><Link to="/grievance">Grievance / Legal Contact</Link></li>
            </ul>
          </nav>
          <nav aria-labelledby="footer-legal">
            <p id="footer-legal" className="site-footer__heading">Legal</p>
            <ul>
              <li><Link to="/terms">Terms &amp; Conditions</Link></li>
              <li><Link to="/privacy">Privacy Policy</Link></li>
              <li><Link to="/affiliate-disclosure">Affiliate Disclosure</Link></li>
            </ul>
          </nav>
        </div>
        <div className="site-footer__legal">
          <p>© {new Date().getFullYear()} {LEGAL_NAME}. All rights reserved. {BRAND} is a brand of {LEGAL_NAME}.</p>
          {cin ? <p>{LEGAL_NAME} · CIN: {cin.value}</p> : null}
        </div>
      </div>
    </footer>
  );
}

export default function Layout() {
  const location = useLocation();

  // Apply the route's SEO title and description on every navigation.
  // Product pages call setPageMeta again after their data loads.
  useEffect(() => {
    setPageMeta({ ...getRouteMeta(location.pathname), path: location.pathname });
    window.scrollTo?.(0, 0);
  }, [location.pathname]);

  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header />
      <main id="main" tabIndex={-1}>
        <ErrorBoundary key={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <Footer />
    </>
  );
}
