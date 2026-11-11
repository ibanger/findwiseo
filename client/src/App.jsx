import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import Home from './pages/Home.jsx';
import Discovery from './pages/Discovery.jsx';
import Search from './pages/Search.jsx';
import ProductDetail from './pages/ProductDetail.jsx';
import Assistant from './pages/Assistant.jsx';
import Compare from './pages/Compare.jsx';
import Deals from './pages/Deals.jsx';
import PriceTracking from './pages/PriceTracking.jsx';
import Wishlist from './pages/Wishlist.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Profile from './pages/Profile.jsx';
import About from './pages/About.jsx';
import Contact from './pages/Contact.jsx';
import Privacy from './pages/Privacy.jsx';
import Terms from './pages/Terms.jsx';
import AffiliateDisclosure from './pages/AffiliateDisclosure.jsx';
import NotFound from './pages/NotFound.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Unsubscribe from './pages/Unsubscribe.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

export default function App() {
  return (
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
        <Route element={<RequireAuth />}>
          <Route path="wishlist" element={<Wishlist />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
