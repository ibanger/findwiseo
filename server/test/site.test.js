// Phase 7: server-rendered metadata, robots, caching and security headers for the site served by Node.
// Uses a minimal index.html in a temporary folder; no database is needed for these paths.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'findwiseo-dist-'));
fs.mkdirSync(path.join(dist, 'assets'));
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><head><title>findwiseo</title><meta name="description" content="x" /></head><body><div id="root"></div></body></html>');
fs.writeFileSync(path.join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');
process.env.CLIENT_DIST_DIR = dist;
process.env.APP_URL = 'https://findwiseo.example';

const { createApp } = await import('../src/app.js');
const site = await import('../src/web/site.js');

let server;
let base;
before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dist, { recursive: true, force: true });
});

test('HTML and JSON-LD escaping cannot break out of the page', () => {
  assert.equal(site.escapeHtml('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  const json = site.safeJsonForScript({ name: '</script><script>alert(1)</script>' });
  assert.ok(!json.includes('</script>'));
  assert.equal(JSON.parse(json).name, '</script><script>alert(1)</script>', 'still the same data once parsed');
});

test('product JSON-LD uses only fresh in-stock market offers, and has no offers block without one', () => {
  const product = {
    name: 'Kettle', brand: 'Brand', description: 'A kettle', imageUrl: 'https://img.invalid/k.jpg', gtin: '04006381333931', category: { name: 'Kitchen' },
    offers: [
      { inStock: true, currency: 'INR', priceCents: 129900 },
      { inStock: true, currency: 'INR', priceCents: 139900 },
      { inStock: false, currency: 'INR', priceCents: 99900 },
      { inStock: true, currency: 'USD', priceCents: 1599 },
    ],
  };
  const ld = site.productJsonLd(product, 'https://findwiseo.example/product/kettle');
  assert.deepEqual(ld.offers, { '@type': 'AggregateOffer', priceCurrency: 'INR', lowPrice: '1299.00', highPrice: '1399.00', offerCount: 2, availability: 'https://schema.org/InStock' });
  assert.equal(ld.gtin14, '04006381333931');
  assert.equal(site.productJsonLd({ ...product, offers: [] }, 'u').offers, undefined);
});

test('the head is injected once, replacing the template title and description', () => {
  const html = site.injectHead('<html><head><title>old</title><meta name="description" content="old" /></head></html>', site.renderHead({ title: 'New', description: 'D', canonical: 'https://findwiseo.example/x' }));
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.match(html, /<title>New<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/findwiseo.example\/x" \/>/);
  assert.ok(!html.includes('content="old"'));
});

test('pages get a canonical URL; private pages are noindex', async () => {
  const about = await (await fetch(`${base}/about`)).text();
  assert.match(about, /<link rel="canonical" href="https:\/\/findwiseo.example\/about" \/>/);
  assert.match(about, /name="robots" content="index,follow"/);
  const reset = await (await fetch(`${base}/reset-password?token=abc`)).text();
  assert.match(reset, /name="robots" content="noindex"/);
  assert.ok(!reset.includes('token=abc'), 'query strings are not echoed into the page');
});

test('robots.txt points to the sitemap and blocks private paths', async () => {
  const res = await fetch(`${base}/robots.txt`);
  const text = await res.text();
  assert.match(res.headers.get('content-type'), /text\/plain/);
  assert.match(text, /Disallow: \/api\//);
  assert.match(text, /Disallow: \/reset-password/);
  assert.match(text, /Sitemap: https:\/\/findwiseo.example\/sitemap.xml/);
});

test('hashed assets are cached for a year; HTML is revalidated', async () => {
  const asset = await fetch(`${base}/assets/app-abc123.js`);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control'), /max-age=31536000, immutable/);
  const page = await fetch(`${base}/discover`);
  assert.equal(page.headers.get('cache-control'), 'no-cache');
});

test('API paths are never answered with the web page', async () => {
  const res = await fetch(`${base}/api/does-not-exist`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type'), /application\/json/);
});

test('responses carry a Content-Security-Policy that allows only this origin for scripts, and a request id', async () => {
  const res = await fetch(`${base}/`);
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /img-src 'self' data: https:/);
  assert.match(res.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  assert.equal(res.headers.get('x-powered-by'), null);
});
