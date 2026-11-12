import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRobots, buildSitemap, validateSiteUrl, PUBLIC_ROUTES } from '../scripts/build-seo.mjs';
import { getRouteMeta } from '../src/lib/seo.js';

test('SITE_URL must be an https URL', () => {
  assert.equal(validateSiteUrl(undefined), null);
  assert.equal(validateSiteUrl('https://example.com/some/path'), 'https://example.com');
  assert.throws(() => validateSiteUrl('http://example.com'), /must use https/);
  assert.throws(() => validateSiteUrl('not a url'), /not a valid URL/);
});

test('robots.txt has no Sitemap line when no site URL is given', () => {
  const robots = buildRobots(null);
  assert.ok(!robots.includes('Sitemap:'));
  assert.ok(robots.includes('Disallow: /api/'));
});

test('robots.txt points to the sitemap when a site URL is given', () => {
  assert.ok(buildRobots('https://example.com/').includes('Sitemap: https://example.com/sitemap.xml'));
});

test('the sitemap lists only public routes and no product pages', () => {
  const xml = buildSitemap('https://example.com');
  for (const route of PUBLIC_ROUTES) {
    assert.ok(xml.includes(`<loc>https://example.com${route}</loc>`), `missing ${route}`);
  }
  assert.ok(!xml.includes('/product/'));
  assert.ok(!xml.includes('/login'));
  assert.ok(!xml.includes('/wishlist'));
});

test('private and legal routes are marked correctly for search engines', () => {
  assert.equal(getRouteMeta('/login').robots, 'noindex');
  assert.equal(getRouteMeta('/dashboard').robots, 'noindex');
  assert.equal(getRouteMeta('/privacy').robots, undefined);
  assert.equal(getRouteMeta('/privacy').title, 'Privacy Policy | FINDWISEO');
  assert.equal(getRouteMeta('/grievance').robots, undefined);
});

test('unknown routes get a noindex not-found title', () => {
  const meta = getRouteMeta('/no-such-page');
  assert.equal(meta.robots, 'noindex');
  assert.match(meta.title, /Page not found/);
});
