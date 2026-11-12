// Per-page SEO: title, description, robots, canonical URL and Open Graph tags. Product pages override these after their
// data loads. FINDWISEO is the brand; BLACKORIGINX PRIVATE LIMITED is the legal operator.
import { BRAND, LEGAL_NAME, SITE_URL } from './company.js';

const PUBLIC = {
  '/': { title: `${BRAND} | Shop smarter. Decide better.`, description: `Compare products, follow price history and find verified deals with ${BRAND}, a shopping-intelligence platform for India.` },
  '/discover': { title: `Discover products | ${BRAND}`, description: `Browse product categories on ${BRAND} and compare verified offers from retailers.` },
  '/search': { title: `Search products | ${BRAND}`, description: `Search products, filter by price and sort results on ${BRAND}.` },
  '/assistant': { title: `AI shopping assistant | ${BRAND}`, description: `Ask ${BRAND} a shopping question. Answers come only from verified product data.` },
  '/compare': { title: `Compare products | ${BRAND}`, description: 'Compare specifications and retailer prices side by side.' },
  '/deals': { title: `Deals and coupons | ${BRAND}`, description: `Active coupons and deals from ${BRAND} retailers, with expiry dates.` },
  '/price-tracking': { title: `Price tracking | ${BRAND}`, description: `See price history and set price alerts for products on ${BRAND}.` },
  '/login': { title: `Log in | ${BRAND}`, description: `Log in to your ${BRAND} account.`, robots: 'noindex' },
  '/register': { title: `Create account | ${BRAND}`, description: `Create a ${BRAND} account to save products and set price alerts.` },
  '/about': { title: `About Us | ${BRAND}`, description: `What ${BRAND} does, its shopping-intelligence mission, and its operator, ${LEGAL_NAME}.` },
  '/contact': { title: `Contact Us | ${BRAND}`, description: `Contact ${BRAND} (${LEGAL_NAME}) with questions, partnership enquiries, privacy requests or feedback.` },
  '/privacy': { title: `Privacy Policy | ${BRAND}`, description: `How ${LEGAL_NAME} collects, uses and protects personal data on ${BRAND}.` },
  '/terms': { title: `Terms & Conditions | ${BRAND}`, description: `The terms for using ${BRAND}, the shopping-intelligence website operated by ${LEGAL_NAME}.` },
  '/affiliate-disclosure': { title: `Affiliate Disclosure | ${BRAND}`, description: `How ${BRAND} may earn commission from affiliate links, and what that means for prices and rankings.` },
  '/grievance': { title: `Grievance & Legal Contact | ${BRAND}`, description: `How to raise a complaint, a privacy request or a legal notice with ${LEGAL_NAME}, operator of ${BRAND}.` },
};

const PRIVATE = {
  '/verify-email': { title: `Confirm your email | ${BRAND}`, description: `Confirm your ${BRAND} email address.`, robots: 'noindex' },
  '/forgot-password': { title: `Reset password | ${BRAND}`, description: `Reset your ${BRAND} password.`, robots: 'noindex' },
  '/reset-password': { title: `Choose a new password | ${BRAND}`, description: `Choose a new ${BRAND} password.`, robots: 'noindex' },
  '/unsubscribe': { title: `Email preferences | ${BRAND}`, description: `Stop ${BRAND} price alert emails.`, robots: 'noindex' },
  '/wishlist': { title: `Wishlist | ${BRAND}`, description: 'Your saved products.', robots: 'noindex' },
  '/dashboard': { title: `Dashboard | ${BRAND}`, description: `Your ${BRAND} dashboard.`, robots: 'noindex' },
  '/profile': { title: `Profile | ${BRAND}`, description: `Your ${BRAND} profile and preferences.`, robots: 'noindex' },
};

export function getRouteMeta(pathname) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (PUBLIC[clean]) return PUBLIC[clean];
  if (PRIVATE[clean]) return PRIVATE[clean];
  if (clean.startsWith('/discover/')) {
    return { title: `Products in this category | ${BRAND}`, description: `Browse verified products and offers in this category on ${BRAND}.` };
  }
  if (clean.startsWith('/product/')) {
    return { title: `Product | ${BRAND}`, description: `Compare retailer offers, specifications and price history for this product on ${BRAND}.` };
  }
  return { title: `Page not found | ${BRAND}`, description: 'The page you were looking for does not exist.', robots: 'noindex' };
}

// The canonical address of an indexable page: the site origin plus the path, without query string or trailing slash.
export function canonicalUrl(pathname, site = SITE_URL) {
  const clean = (pathname || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return `${site.replace(/\/+$/, '')}${clean === '/' ? '/' : clean}`;
}

export function setPageMeta({ title, description, robots = 'index,follow', path }) {
  if (title) document.title = title;
  setMeta('name', 'description', description);
  setMeta('name', 'robots', robots);
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', description);
  setMeta('property', 'og:site_name', BRAND);
  setMeta('property', 'og:type', 'website');
  const indexable = !String(robots).includes('noindex');
  const href = indexable && path ? canonicalUrl(path) : null;
  setMeta('property', 'og:url', href);
  setCanonical(href);
}

function setMeta(attr, key, value) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!value) {
    if (el && attr === 'property') el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

// Pages that are not indexed carry no canonical link.
function setCanonical(href) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!href) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}
