// Per-page SEO titles and descriptions. Product pages override these after their data loads.
const BRAND = 'findwiseo';

const PUBLIC = {
  '/': { title: `${BRAND} | Shop smarter. Decide better.`, description: 'Compare products, follow price history and find verified deals with findwiseo, a shopping intelligence site for India.' },
  '/discover': { title: `Discover products | ${BRAND}`, description: 'Browse product categories on findwiseo and compare verified offers from retailers.' },
  '/search': { title: `Search products | ${BRAND}`, description: 'Search products, filter by price and sort results on findwiseo.' },
  '/assistant': { title: `AI shopping assistant | ${BRAND}`, description: 'Ask findwiseo a shopping question. Answers come only from verified product data.' },
  '/compare': { title: `Compare products | ${BRAND}`, description: 'Compare specifications and retailer prices side by side on findwiseo.' },
  '/deals': { title: `Deals and coupons | ${BRAND}`, description: 'Active coupons and deals from findwiseo retailers, with expiry dates.' },
  '/price-tracking': { title: `Price tracking | ${BRAND}`, description: 'See price history and set price alerts for products on findwiseo.' },
  '/login': { title: `Log in | ${BRAND}`, description: 'Log in to your findwiseo account.', robots: 'noindex' },
  '/register': { title: `Create account | ${BRAND}`, description: 'Create a findwiseo account to save products and set price alerts.' },
  '/about': { title: `About | ${BRAND}`, description: 'About findwiseo, a shopping intelligence platform for India.' },
  '/contact': { title: `Contact | ${BRAND}`, description: 'Contact the findwiseo team with questions, partnership requests or feedback.' },
  '/privacy': { title: `Privacy policy (draft) | ${BRAND}`, description: 'How findwiseo handles personal data. Draft pending legal review.' },
  '/terms': { title: `Terms and conditions (draft) | ${BRAND}`, description: 'Terms of use for findwiseo. Draft pending legal review.' },
  '/affiliate-disclosure': { title: `Affiliate disclosure (draft) | ${BRAND}`, description: 'How findwiseo earns commission from affiliate links. Draft pending legal review.' },
};

const PRIVATE = {
  '/verify-email': { title: `Confirm your email | ${BRAND}`, description: 'Confirm your findwiseo email address.', robots: 'noindex' },
  '/forgot-password': { title: `Reset password | ${BRAND}`, description: 'Reset your findwiseo password.', robots: 'noindex' },
  '/reset-password': { title: `Choose a new password | ${BRAND}`, description: 'Choose a new findwiseo password.', robots: 'noindex' },
  '/unsubscribe': { title: `Email preferences | ${BRAND}`, description: 'Stop findwiseo price alert emails.', robots: 'noindex' },
  '/wishlist': { title: `Wishlist | ${BRAND}`, description: 'Your saved products.', robots: 'noindex' },
  '/dashboard': { title: `Dashboard | ${BRAND}`, description: 'Your findwiseo dashboard.', robots: 'noindex' },
  '/profile': { title: `Profile | ${BRAND}`, description: 'Your findwiseo profile and preferences.', robots: 'noindex' },
};

export function getRouteMeta(pathname) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (PUBLIC[clean]) return PUBLIC[clean];
  if (PRIVATE[clean]) return PRIVATE[clean];
  if (clean.startsWith('/discover/')) {
    return { title: `Products in this category | ${BRAND}`, description: 'Browse verified products and offers in this category on findwiseo.' };
  }
  if (clean.startsWith('/product/')) {
    return { title: `Product | ${BRAND}`, description: 'Compare retailer offers, specifications and price history for this product on findwiseo.' };
  }
  return { title: `Page not found | ${BRAND}`, description: 'The page you were looking for does not exist.', robots: 'noindex' };
}

export function setPageMeta({ title, description, robots = 'index,follow' }) {
  if (title) document.title = title;
  setMeta('name', 'description', description);
  setMeta('name', 'robots', robots);
}

function setMeta(attr, key, value) {
  if (!value) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}
