// Single source of truth for the brand and the company that operates it.
//
// FINDWISEO is a brand. It is not a separate company: it is operated by BLACKORIGINX PRIVATE LIMITED.
//
// Registry details (CIN, office address, capital, directors) were supplied by the operator but have NOT yet been
// checked against the Ministry of Corporate Affairs master data. Each one carries `verified: false` and is never
// shown on the site until someone checks it on the MCA portal and changes the flag to `true` (with the date).
// Do not add a field here that nobody has supplied, and do not show a field that is not verified.

export const BRAND = 'FINDWISEO';
export const LEGAL_NAME = 'BLACKORIGINX PRIVATE LIMITED';
export const COUNTRY = 'India';
export const SITE_URL = 'https://findwiseo-client.vercel.app';
export const TAGLINE = 'A shopping-intelligence platform operated by BLACKORIGINX PRIVATE LIMITED.';

// `public: false` marks personal details that stay off the site even once verified, unless the operator approves them.
export const REGISTRY = [
  { key: 'cin', label: 'CIN', value: 'U62099UP2026PTC248245', verified: false, verifiedOn: null },
  { key: 'incorporated', label: 'Incorporated', value: '22 May 2026', verified: false, verifiedOn: null },
  {
    key: 'registeredOffice',
    label: 'Registered office',
    value: 'C/O Shiv Dayal, Moh Farrashan Shahabad, Shahabad (Rampur), Uttar Pradesh, India – 244922',
    verified: false,
    verifiedOn: null,
  },
  { key: 'operationalOffice', label: 'Operational office', value: 'Gurugram, Haryana, India', verified: false, verifiedOn: null },
  { key: 'authorisedCapital', label: 'Authorised share capital', value: '₹1,00,000', verified: false, verifiedOn: null, public: false },
  { key: 'paidUpCapital', label: 'Paid-up share capital', value: '₹10,000', verified: false, verifiedOn: null, public: false },
];

// Only details that are verified and meant for publication. Pages and the footer read from here, never from REGISTRY.
export function publishedFacts(registry = REGISTRY) {
  return registry.filter((f) => f.verified === true && f.public !== false && Boolean(f.value));
}

export function publishedFact(key, registry = REGISTRY) {
  return publishedFacts(registry).find((f) => f.key === key) || null;
}

// The date the legal texts were last revised. Change it whenever their content changes.
export const LEGAL_UPDATED = '12 November 2026';
