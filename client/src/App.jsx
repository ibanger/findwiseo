import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import Home from './pages/Home.jsx';
import NotFound from './pages/NotFound.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

const Discovery = lazy(() => import('./pages/Discovery.jsx'));
const Search = lazy(() => import('./pages/Search.jsx'));
const ProductDetail = lazy(() => import('./pages/ProductDetail.jsx'));
const Assistant = lazy(() => import('./pages/Assistant.jsx'));
const Compare = lazy(() => import('./pages/Compare.jsx'));
const Deals = lazy(() => import('./pages/Deals.jsx'));
const PriceTracking = lazy(() => import('./pages/PriceTracking.jsx'));
const Wishlist = lazy(() => import('./pages/Wishlist.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const About = lazy(() => import('./pages/About.jsx'));
const Contact = lazy(() => import('./pages/Contact.jsx'));
const Privacy = lazy(() => import('./pages/Privacy.jsx'));
const Terms = lazy(() => import('./pages/Terms.jsx'));
const AffiliateDisclosure = lazy(() => import('./pages/AffiliateDisclosure.jsx'));
const Grievance = lazy(() => import('./pages/Grievance.jsx'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail.jsx'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));
const Unsubscribe = lazy(() => import('./pages/Unsubscribe.jsx'));

export default function App() {
  // Pages other than the home page load on first visit, so the first screen downloads less JavaScript.
  return (
    <Suspense fallback={<div className="container section"><p className="muted">Loading…</p></div>}>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="discover" element={<Discovery />} />
        <Route path="discover/:category" element={<Discovery />} />
        <Route path="search" element={<Search />} />
        <Route path="product/:slug" element={<ProductDetail />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="compare" element={<Compare />} />
        <Route path="deals" element={<Deals />} />
        <Route path="price-tracking" element={<PriceTracking />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="unsubscribe" element={<Unsubscribe />} />
        <Route path="about" element={<About />} />
        <Route path="contact" element={<Contact />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="terms" element={<Terms />} />
        <Route path="affiliate-disclosure" element={<AffiliateDisclosure />} />
        <Route path="grievance" element={<Grievance />} />
        <Route element={<RequireAuth />}>
          <Route path="wishlist" element={<Wishlist />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
