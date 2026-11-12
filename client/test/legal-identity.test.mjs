// Company identity, legal pages, footer and internal links. Reads the source files; no browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND, LEGAL_NAME, REGISTRY, publishedFacts, publishedFact } from '../src/lib/company.js';
import { CONTACT_TOPICS, MESSAGE_LIMIT, initialTopic } from '../src/lib/contactTopics.js';
import { canonicalUrl, getRouteMeta } from '../src/lib/seo.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const sourceFiles = (dir) => fs.readdirSync(path.join(root, dir), { recursive: true })
  .filter((f) => /\.(jsx?|mjs)$/.test(f)).map((f) => path.join(dir, f));
const SRC = sourceFiles('src');
const appRoutes = [...read('src/App.jsx').matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => `/${m[1]}`).filter((p) => p !== '/*');

const LEGAL_PAGES = ['Terms', 'Privacy', 'AffiliateDisclosure', 'Grievance'];
const FOOTER_LINKS = {
  '/about': 'About Us',
  '/contact': 'Contact Us',
  '/terms': 'Terms &amp; Conditions',
  '/privacy': 'Privacy Policy',
  '/affiliate-disclosure': 'Affiliate Disclosure',
  '/grievance': 'Grievance / Legal Contact',
};

test('unverified registry details are never published', () => {
  const sample = [
    { key: 'a', label: 'A', value: 'x', verified: false },
    { key: 'b', label: 'B', value: 'y', verified: true, verifiedOn: '2026-11-12' },
    { key: 'c', label: 'C', value: 'z', verified: true, verifiedOn: '2026-11-12', public: false },
    { key: 'd', label: 'D', value: '', verified: true, verifiedOn: '2026-11-12' },
  ];
  assert.deepEqual(publishedFacts(sample).map((f) => f.key), ['b']);
  assert.equal(publishedFact('a', sample), null);
  for (const fact of publishedFacts()) assert.ok(fact.verified === true, `${fact.key} must be verified`);
});

test('a verified registry detail records the date it was checked', () => {
  for (const fact of REGISTRY.filter((f) => f.verified)) {
    assert.match(String(fact.verifiedOn), /^\d{4}-\d{2}-\d{2}$/, `${fact.key} is verified but has no verifiedOn date`);
  }
});

test('registry values appear only in company.js, so the verification flag controls what is shown', () => {
  for (const file of SRC.filter((f) => !f.endsWith(path.join('lib', 'company.js')))) {
    const text = read(file);
    for (const fact of REGISTRY) {
      assert.ok(!text.includes(fact.value), `${file} hard-codes the ${fact.key} value`);
    }
  }
});

test('FINDWISEO is presented as a brand of the operator, not a separate company', () => {
  assert.equal(BRAND, 'FINDWISEO');
  assert.equal(LEGAL_NAME, 'BLACKORIGINX PRIVATE LIMITED');
  for (const file of SRC) {
    assert.ok(!/FINDWISEO (Private Limited|Pvt\.? Ltd|Inc\b|LLP|Limited)/i.test(read(file)), `${file} names FINDWISEO as a company`);
  }
});

test('the footer links to every company and legal page, and each one is routed', () => {
  const layout = read('src/components/Layout.jsx');
  for (const [to, label] of Object.entries(FOOTER_LINKS)) {
    assert.ok(layout.includes(`<Link to="${to}">${label}</Link>`), `footer is missing ${label}`);
    assert.ok(appRoutes.includes(to), `${to} has no route`);
  }
  assert.match(layout, /© \{new Date\(\)\.getFullYear\(\)\} \{LEGAL_NAME\}/);
  assert.match(layout, /publishedFact\('cin'\)/, 'the CIN is shown only once verified');
});

test('every internal link in the app points to a route that exists', () => {
  const matches = (route, target) => {
    const a = route.split('/');
    const b = target.split('/');
    return a.length === b.length && a.every((seg, i) => seg.startsWith(':') ? b[i] !== '' : seg === b[i]);
  };
  for (const file of SRC.filter((f) => f.endsWith('.jsx'))) {
    for (const m of read(file).matchAll(/\bto=["'{`]+(\/[^"'`}\s]*)/g)) {
      const target = m[1].split(/[?#$]/)[0].replace(/\/$/, '') || '/';
      if (target === '/') continue;
      const literal = target.replace(/\/\$\{.*$/, '');
      assert.ok(appRoutes.some((r) => matches(r, target) || r === literal || r.startsWith(`${literal}/`)), `${file}: broken link ${m[1]}`);
    }
  }
});

test('each legal page lists contents that match its headings', () => {
  for (const page of LEGAL_PAGES) {
    const text = read(`src/pages/${page}.jsx`);
    const listed = [...text.matchAll(/\{ id: '([^']+)', label:/g)].map((m) => m[1]);
    const headings = [...text.matchAll(/<LegalSection id="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(listed.length >= 5, `${page} lists too few sections`);
    assert.deepEqual(listed, headings, `${page}: "On this page" list and headings differ`);
    assert.equal(new Set(headings).size, headings.length, `${page} has duplicate section ids`);
  }
});

test('the legal pages cover the required topics', () => {
  const required = {
    Terms: ['Product listings and retailers', 'Prices and availability', 'Affiliate links', 'Intellectual property', 'Limitation of liability', 'Suspension and termination', 'Governing law', 'laws of India', 'Contact'],
    Privacy: ['Information we collect', 'Accounts and registration', 'Cookies', 'Sign-in and authentication', 'Service providers', 'Sharing and disclosure', 'How long we keep it', 'Your rights', 'Security', 'Updates'],
    AffiliateDisclosure: ['may earn a commission', 'does not mean an offer is the lowest price', 'can change at any time'],
    Grievance: ['/contact?topic=grievance', '/contact?topic=privacy', '/contact?topic=legal'],
  };
  for (const [page, phrases] of Object.entries(required)) {
    const text = read(`src/pages/${page}.jsx`);
    for (const phrase of phrases) assert.ok(text.includes(phrase), `${page} is missing "${phrase}"`);
  }
});

test('no placeholders, invented contact details or compliance claims are published', () => {
  for (const file of SRC) {
    const text = read(file);
    assert.ok(!/NOT SUPPLIED|PENDING (LEGAL )?REVIEW|<Placeholder/.test(text), `${file} still has a placeholder`);
    assert.ok(!/[\w.+-]+@(?!example\.)[\w-]+\.[\w.]+/.test(text.replace(/@\/|@media|@import/g, '')), `${file} contains an email address`);
    assert.ok(!/\+91[\s-]?\d|\b\d{5}[\s-]\d{5}\b/.test(text), `${file} contains a phone number`);
    assert.ok(!/\b(fully compliant|certified|ISO 27001|SOC 2|GDPR[- ]compliant|PCI[- ]DSS)\b/i.test(text), `${file} claims a certification or compliance`);
    assert.ok(!/Grievance Officer:/i.test(text), `${file} names a grievance officer`);
  }
});

test('no words run together where a JSX line ends or starts with a name or link', () => {
  for (const file of SRC.filter((f) => f.endsWith('.jsx'))) {
    const text = read(file);
    assert.ok(!/(\{(BRAND|LEGAL_NAME|COUNTRY)\}|<\/Link>|<\/strong>)\n\s*[A-Za-z(]/.test(text), `${file}: missing {' '} after a line-ending expression`);
    assert.ok(!/[A-Za-z,]\n\s*(\{(BRAND|LEGAL_NAME|COUNTRY)\}|<Link )/.test(text), `${file}: missing {' '} before a line-starting expression`);
  }
});

test('legal pages say they have not yet been reviewed by a lawyer', () => {
  assert.match(read('src/components/LegalDraft.jsx'), /has not yet been reviewed by\s+a lawyer/);
});

test('contact topics match the server list and unknown topics fall back to general', () => {
  assert.equal(initialTopic('grievance'), 'grievance');
  assert.equal(initialTopic('<script>'), 'general');
  assert.equal(initialTopic(null), 'general');
  const server = fs.readFileSync(path.join(root, '../server/src/validation/schemas.js'), 'utf8');
  const serverTopics = JSON.parse(server.match(/CONTACT_TOPICS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.deepEqual(CONTACT_TOPICS.map((t) => t.value), serverTopics);
  assert.equal(MESSAGE_LIMIT, 3000, 'matches the server contactSchema limit');
});

test('legal and company pages have FINDWISEO titles, descriptions naming the operator, and canonical URLs', () => {
  for (const route of ['/about', '/contact', '/terms', '/privacy', '/affiliate-disclosure', '/grievance']) {
    const meta = getRouteMeta(route);
    assert.match(meta.title, / \| FINDWISEO$/, route);
    assert.ok(meta.description.length >= 50 && meta.description.length <= 170, `${route} description length`);
    assert.equal(meta.robots, undefined, `${route} must be indexable`);
  }
  assert.match(getRouteMeta('/privacy').description, /BLACKORIGINX PRIVATE LIMITED/);
  assert.equal(canonicalUrl('/terms'), 'https://findwiseo-client.vercel.app/terms');
  assert.equal(canonicalUrl('/terms/'), 'https://findwiseo-client.vercel.app/terms');
  assert.equal(canonicalUrl('/'), 'https://findwiseo-client.vercel.app/');
  assert.equal(canonicalUrl('/search?q=kettle'), 'https://findwiseo-client.vercel.app/search');
});
