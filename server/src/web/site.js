import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { getProductBySlug, FRESH_OFFER_CONDITION } from '../services/productService.js';
import { HttpError } from '../utils/httpError.js';

// Serves the built website (client/dist) when CLIENT_DIST_DIR is set, so the site and /api share one origin, as the
// SameSite=Strict session cookie requires.
//
// Search engines and link previews get real metadata without running JavaScript:
//   - every page: canonical URL and robots directive
//   - product pages: title, description, Open Graph tags, and schema.org Product JSON-LD built ONLY from database
//     rows (fresh, in-stock offers in the launch market). A product with no current offer gets no offers block.
//   - /sitemap.xml from the catalogue, /robots.txt pointing to it.

const PUBLIC_ROUTES = ['/', '/discover', '/search', '/assistant', '/compare', '/deals', '/price-tracking', '/register', '/about', '/contact', '/privacy', '/terms', '/affiliate-disclosure'];
const NOINDEX_PREFIXES = ['/login', '/wishlist', '/dashboard', '/profile', '/verify-email', '/forgot-password', '/reset-password', '/unsubscribe'];

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JSON inside <script>: "<" is escaped so the data can never close the script element.
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);
export const safeJsonForScript = (value) => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .split(LINE_SEPARATOR).join('\\u2028')
  .split(PARAGRAPH_SEPARATOR).join('\\u2029');

export function productJsonLd(product, url) {
  const offers = product.offers.filter((o) => o.inStock && o.currency === env.market.currency);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url,
  };
  if (product.brand) data.brand = { '@type': 'Brand', name: product.brand };
  if (product.description) data.description = product.description.slice(0, 5000);
  if (product.imageUrl) data.image = [product.imageUrl];
  if (product.gtin) data.gtin14 = product.gtin;
  if (product.category) data.category = product.category.name;
  if (offers.length) {
    const prices = offers.map((o) => o.priceCents);
    data.offers = {
      '@type': 'AggregateOffer',
      priceCurrency: env.market.currency,
      lowPrice: (Math.min(...prices) / 100).toFixed(2),
      highPrice: (Math.max(...prices) / 100).toFixed(2),
      offerCount: offers.length,
      availability: 'https://schema.org/InStock',
    };
  }
  return data;
}

export function renderHead({ title, description, canonical, robots = 'index,follow', ogType = 'website', image, jsonLd = [] }) {
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="${escapeHtml(robots)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:site_name" content="findwiseo" />`,
    `<meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    image ? `<meta property="og:image" content="${escapeHtml(image)}" />` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    ...jsonLd.map((d) => `<script type="application/ld+json">${safeJsonForScript(d)}</script>`),
  ];
  return tags.filter(Boolean).join('\n    ');
}

// Replaces the template's own <title> and description with the rendered head.
export function injectHead(template, head) {
  return template
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="description"[^>]*>\s*/i, '')
    .replace('</head>', `    ${head}\n  </head>`);
}

export async function headForPath(pathname) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const canonical = `${env.appUrl}${clean === '/' ? '/' : clean}`;
  const productMatch = /^\/product\/([^/]+)$/.exec(clean);
  if (productMatch) {
    let product;
    try {
      product = await getProductBySlug(decodeURIComponent(productMatch[1]));
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) {
        return { status: 404, head: renderHead({ title: 'Product not found | findwiseo', description: 'This product is not in the findwiseo catalogue.', canonical, robots: 'noindex' }) };
      }
      throw error;
    }
    const description = product.description
      ? product.description.slice(0, 155)
      : `Compare current retailer offers, specifications and recorded price history for ${product.name} on findwiseo.`;
    const breadcrumbs = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Discover', item: `${env.appUrl}/discover` },
        ...(product.category ? [{ '@type': 'ListItem', position: 2, name: product.category.name, item: `${env.appUrl}/discover/${product.category.slug}` }] : []),
        { '@type': 'ListItem', position: product.category ? 3 : 2, name: product.name, item: canonical },
      ],
    };
    return {
      status: 200,
      head: renderHead({ title: `${product.name} | findwiseo`, description, canonical, ogType: 'product', image: product.imageUrl, jsonLd: [productJsonLd(product, canonical), breadcrumbs] }),
    };
  }
  const noindex = NOINDEX_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`));
  return {
    status: 200,
    head: renderHead({
      title: 'findwiseo | Shop smarter. Decide better.',
      description: 'Compare products, follow price history and find verified deals with findwiseo.',
      canonical,
      robots: noindex ? 'noindex' : 'index,follow',
    }),
  };
}

export async function buildSitemap() {
  const products = await query(
    `SELECT p.slug, MAX(o.last_checked_at) AS lastmod
     FROM products p JOIN product_offers o ON o.product_id = p.id AND ${FRESH_OFFER_CONDITION}
     GROUP BY p.id, p.slug ORDER BY p.slug LIMIT 45000`,
    [env.catalogue.offerMaxAgeHours],
  );
  const categories = await query('SELECT slug FROM categories ORDER BY slug LIMIT 5000');
  const url = (loc, lastmod) => `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
  const lines = [
    ...PUBLIC_ROUTES.map((r) => url(`${env.appUrl}${r}`)),
    ...categories.map((c) => url(`${env.appUrl}/discover/${encodeURIComponent(c.slug)}`)),
    ...products.map((p) => url(`${env.appUrl}/product/${encodeURIComponent(p.slug)}`, p.lastmod)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join('\n')}\n</urlset>\n`;
}

export function buildRobots() {
  return [
    'User-agent: *',
    'Disallow: /api/',
    ...NOINDEX_PREFIXES.map((p) => `Disallow: ${p}`),
    'Allow: /',
    '',
    `Sitemap: ${env.appUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

export function mountSite(app, distDir) {
  const indexFile = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexFile)) throw new Error(`CLIENT_DIST_DIR has no index.html: ${distDir}`);
  const template = fs.readFileSync(indexFile, 'utf8');
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  app.get('/robots.txt', (req, res) => res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(buildRobots()));
  app.get('/sitemap.xml', wrap(async (req, res) => {
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(await buildSitemap());
  }));

  // Hashed build files never change: cache for a year. Everything else is revalidated.
  app.use(express.static(distDir, {
    index: false,
    setHeaders: (res, filePath) => {
      res.set('Cache-Control', filePath.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
    },
  }));

  // Every other non-API path is a page of the single-page app.
  app.get(/^(?!\/api(\/|$)).*/, wrap(async (req, res) => {
    const { status, head } = await headForPath(req.path);
    res.status(status).type('html').set('Cache-Control', 'no-cache').send(injectHead(template, head));
  }));
}
