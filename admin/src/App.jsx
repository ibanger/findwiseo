import { useCallback, useEffect, useState } from 'react';
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { api, navFor } from './lib.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Tickets, { TicketDetail } from './pages/Tickets.jsx';
import Coupons from './pages/Coupons.jsx';
import Users from './pages/Users.jsx';
import Catalogue from './pages/Catalogue.jsx';
import Affiliate from './pages/Affiliate.jsx';
import Integrations from './pages/Integrations.jsx';
import Audit from './pages/Audit.jsx';
import Admins from './pages/Admins.jsx';

const PAGES = {
  '/': Dashboard, '/coupons': Coupons, '/users': Users, '/catalogue': Catalogue, '/affiliate': Affiliate,
  '/integrations': Integrations, '/audit': Audit, '/admins': Admins,
};

export default function App() {
  const [admin, setAdmin] = useState(undefined); // undefined: checking; null: signed out
  const [problem, setProblem] = useState('');
  const navigate = useNavigate();

  const refresh = useCallback(() => {
    api('/auth/me')
      .then((d) => setAdmin(d.admin))
      .catch((e) => {
        setAdmin(null);
        if (e.status === 503) setProblem(e.message);
      });
  }, []);
  useEffect(refresh, [refresh]);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setAdmin(null);
    navigate('/');
  };

  if (admin === undefined) return <p className="center muted">Checking sign-in…</p>;
  if (!admin) return <Login problem={problem} onSignedIn={(a) => { setAdmin(a); navigate('/'); }} />;

  const nav = navFor(admin.permissions);
  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <aside className="sidebar">
        <p className="brand">FINDWISEO <span>Admin</span></p>
        <nav aria-label="Admin">
          {nav.map((item) => <NavLink key={item.to} to={item.to} end={item.to === '/'}>{item.label}</NavLink>)}
        </nav>
        <div className="whoami">
          <p>{admin.displayName}</p>
          <p className="muted">{admin.roleLabel}</p>
          <button className="btn btn--ghost" onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main id="main" tabIndex={-1}>
        <Routes>
          {nav.filter((item) => PAGES[item.to]).map((item) => {
            const Page = PAGES[item.to];
            return <Route key={item.to} path={item.to} element={<Page admin={admin} />} />;
          })}
          {admin.permissions.includes('tickets.read') ? (
            <>
              <Route path="/tickets" element={<Tickets />} />
              <Route path="/tickets/:id" element={<TicketDetail admin={admin} />} />
            </>
          ) : null}
          <Route path="*" element={<section><h1>Not available</h1><p>This page does not exist or your role does not include it.</p></section>} />
        </Routes>
      </main>
    </div>
  );
}
