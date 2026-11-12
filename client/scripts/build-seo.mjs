// Generates public/robots.txt and public/sitemap.xml from the SITE_URL environment variable.
// Runs automatically before `npm run build` (see package.json "prebuild").
//
// If SITE_URL is not set, no sitemap is written and robots.txt has no Sitemap line. Nothing is guessed:
// the domain has not been confirmed, so no URLs are invented.
//
// Usage: SITE_URL=https://your-confirmed-domain.example npm run build
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '../public');

// Public, indexable routes only. Product pages are added later, from real catalogue data.
export const PUBLIC_ROUTES = [
  '/',
  '/discover',
  '/search',
  '/assistant',
  '/compare',
  '/deals',
  '/price-tracking',
  '/register',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/affiliate-disclosure',
  '/grievance',
];

export function buildRobots(siteUrl) {
  const lines = [
    'User-agent: *',
    'Disallow: /api/',
    'Disallow: /login',
    'Disallow: /wishlist',
    'Disallow: /dashboard',
    'Disallow: /profile',
    'Disallow: /verify-email',
    'Disallow: /forgot-password',
    'Disallow: /reset-password',
    'Disallow: /unsubscribe',
    'Allow: /',
  ];
  if (siteUrl) {
    lines.push('', `Sitemap: ${siteUrl.replace(/\/+$/, '')}/sitemap.xml`);
  }
  return lines.join('\n') + '\n';
}

export function buildSitemap(siteUrl) {
  const base = siteUrl.replace(/\/+$/, '');
  const urls = PUBLIC_ROUTES.map((route) => `  <url><loc>${base}${route === '/' ? '/' : route}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function validateSiteUrl(value) {
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`SITE_URL is not a valid URL: ${value}`);
  }
  if (url.protocol !== 'https:') throw new Error('SITE_URL must use https');
  return url.origin;
}

function main() {
  const siteUrl = validateSiteUrl(process.env.SITE_URL);
  fs.writeFileSync(path.join(publicDir, 'robots.txt'), buildRobots(siteUrl));
  if (siteUrl) {
    fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), buildSitemap(siteUrl));
    console.log(`SEO files written for ${siteUrl}`);
  } else {
    console.warn('SITE_URL is not set. robots.txt written without a Sitemap line; sitemap.xml not written.');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
