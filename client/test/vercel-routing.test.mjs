// Vercel SPA fallback (client/vercel.json). Vercel serves an existing file first and applies rewrites only when no
// file matches, so these checks make sure that every React Router route is rewritten to index.html, and that API
// requests and file-like paths are never rewritten (a missing asset must stay a 404, not become the app shell).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const config = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const appSource = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

// Vercel source patterns used here: literal segments and ":name" (exactly one path segment).
const toRegExp = (source) => new RegExp(`^${source.split('/').map((s) => (s.startsWith(':') ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}$`);
const rewrites = config.rewrites.map((r) => ({ ...r, re: toRegExp(r.source) }));
const rewritten = (pathname) => rewrites.find((r) => r.re.test(pathname));

// Every <Route path="..."> in App.jsx except the catch-all, with sample values for parameters.
const appRoutes = [...appSource.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');

test('vercel.json only uses plain rewrites to the app shell', () => {
  assert.deepEqual(Object.keys(config).filter((k) => k !== '$schema').sort(), ['rewrites']);
  assert.ok(rewrites.length > 0);
  for (const r of rewrites) {
    assert.equal(r.destination, '/index.html', r.source);
    assert.match(r.source, /^\/[a-z0-9\-/:]+$/, `${r.source} must be a literal path or :param, never a wildcard`);
  }
});

test('every React Router route is served the app on direct visits and refreshes', () => {
  assert.ok(appRoutes.length >= 20, 'routes were read from App.jsx');
  for (const route of appRoutes) {
    const sample = `/${route.replace(/:[a-z]+/gi, 'test-only-value')}`;
    assert.ok(rewritten(sample), `${sample} (route "${route}") has no rewrite in vercel.json`);
  }
  for (const p of ['/search', '/deals', '/compare', '/product/test-only-phone-a', '/discover/test-only-category']) assert.ok(rewritten(p), p);
});

test('no rewrite exists that App.jsx does not route', () => {
  const known = new Set(appRoutes.map((r) => `/${r}`));
  for (const r of rewrites) assert.ok(known.has(r.source), `${r.source} is not a route in App.jsx`);
});

test('API requests, assets, images, fonts and other files are never rewritten', () => {
  for (const p of [
    '/api/health', '/api/auth/google/callback', '/api/products/search', '/api',
    '/assets/index-abc123.js', '/assets/index-abc123.css', '/brand/findwiseo-logo.png', '/favicon.ico',
    '/robots.txt', '/sitemap.xml', '/fonts/inter.woff2', '/index.html', '/404.html',
    '/search/extra/segments', '/product', '/product/a/b', '/no-such-page',
  ]) {
    assert.equal(rewritten(p), undefined, `${p} must not be rewritten to index.html`);
  }
});
