import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext.jsx';
import { getRouteMeta, setPageMeta } from '../lib/seo.js';
import ErrorBoundary from './ErrorBoundary.jsx';
import MarketSelector from './MarketSelector.jsx';

export function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="findwiseo home">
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
  return (
    <footer className="site-footer">
      <div className="container">
        <div>
          <Wordmark />
          <p className="muted" style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>Shop smarter. Decide better.</p>
          <p className="muted" style={{ fontSize: '0.85rem' }}>© BLACKORIGINX PRIVATE LIMITED</p>
        </div>
        <nav aria-label="Footer">
          <Link to="/about">About</Link>
          <Link to="/contact">Contact</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/affiliate-disclosure">Affiliate disclosure</Link>
        </nav>
      </div>
    </footer>
  );
}

export default function Layout() {
  const location = useLocation();

  // Apply the route's SEO title and description on every navigation.
  // Product pages call setPageMeta again after their data loads.
  useEffect(() => {
    setPageMeta(getRouteMeta(location.pathname));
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
