import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { notFound } from '../utils/httpError.js';
import { escapeLike } from '../utils/sql.js';
import { buildFulltextQuery, searchTokens } from '../utils/search.js';
import { marketCurrency } from '../config/markets.js';

// Best (lowest) current offer per product, used for list prices, price filters and sorting.
// - Only offers in ONE currency are compared, so a USD price is never treated as cheaper than an INR price.
// - Only active retailers count, matching what the product page shows.
// - The "from" price uses in-stock offers only; offers that are out of stock are still counted.
// - Only fresh offers count: a price not refreshed by an import or feed within OFFER_MAX_AGE_HOURS is not shown.
// - Only retailers selling to the chosen market count (MARKET_CONDITION).
// The subquery's placeholders must be the first values in the params array: use bestOfferParams().
export const FRESH_OFFER_CONDITION = 'o.last_checked_at >= (NOW() - INTERVAL ? HOUR)';

// A retailer belongs to the market in retailers.country; NULL means "not specified" and counts as the launch
// market (DEFAULT_COUNTRY). Two placeholders: the launch country, then the chosen country.
export const MARKET_CONDITION = 'COALESCE(r.country, ?) = ?';

export const BEST_OFFER_JOIN = `
  LEFT JOIN (
    SELECT o.product_id,
           MIN(CASE WHEN o.in_stock = 1 THEN o.price_cents END) AS best_price_cents,
           COUNT(*) AS offer_count,
           SUM(o.in_stock = 1) AS in_stock_offer_count
    FROM product_offers o
    JOIN retailers r ON r.id = o.retailer_id AND r.is_active = 1 AND ${MARKET_CONDITION}
    WHERE o.currency = ? AND ${FRESH_OFFER_CONDITION}
    GROUP BY o.product_id
  ) best ON best.product_id = p.id
`;

// Placeholder values for BEST_OFFER_JOIN, in SQL order: market (2), currency, freshness.
// The currency defaults to the chosen market's own currency.
export function bestOfferParams(currency, country = env.market.country) {
  return [env.market.country, country, currency || marketCurrency(country) || env.market.currency, env.catalogue.offerMaxAgeHours];
}

function mapProductSummary(row, currency) {
  return {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    imageUrl: row.image_url,
    category: row.category_slug ? { slug: row.category_slug, name: row.category_name } : null,
    bestPriceCents: row.best_price_cents === null || row.best_price_cents === undefined ? null : Number(row.best_price_cents),
    currency,
    offerCount: Number(row.offer_count || 0),
    inStockOfferCount: Number(row.in_stock_offer_count || 0),
  };
}

export async function searchProducts(filters) {
  const country = filters.country || env.market.country;
  const currency = filters.currency || marketCurrency(country) || env.market.currency;
  const where = [];
  // The BEST_OFFER_JOIN placeholders come first in the SQL, so their values are the first parameters.
  const params = bestOfferParams(currency, country);

  // Full-text search (migration 004) when the query has an indexable word; otherwise a literal LIKE match,
  // which still finds short codes such as "4K" or "S2" that the full-text index does not hold.
  const ftQuery = filters.q ? buildFulltextQuery(filters.q) : null;
  if (ftQuery) {
    where.push(`MATCH(p.name, p.brand, p.description) AGAINST (? IN BOOLEAN MODE)`);
    params.push(ftQuery);
  } else if (filters.q) {
    where.push('(p.name LIKE ? OR p.brand LIKE ?)');
    const like = `%${escapeLike(filters.q)}%`;
    params.push(like, like);
  }
  if (filters.category) {
    // The category and every subcategory below it, at any depth.
    where.push(`p.category_id IN (
      WITH RECURSIVE tree AS (
        SELECT id FROM categories WHERE slug = ?
        UNION ALL
        SELECT child.id FROM categories child JOIN tree ON child.parent_id = tree.id
      )
      SELECT id FROM tree)`);
    params.push(filters.category);
  }
  if (filters.retailer) {
    // Products that this retailer currently offers (active retailer, fresh price, any currency).
    where.push(`EXISTS (
      SELECT 1 FROM product_offers o
      JOIN retailers r ON r.id = o.retailer_id AND r.is_active = 1
      WHERE o.product_id = p.id AND r.slug = ? AND ${FRESH_OFFER_CONDITION})`);
    params.push(filters.retailer, env.catalogue.offerMaxAgeHours);
  }
  if (filters.brand) {
    where.push('p.brand = ?');
    params.push(filters.brand);
  }
  if (filters.minPrice !== undefined) {
    where.push('best.best_price_cents >= ?');
    params.push(filters.minPrice);
  }
  if (filters.maxPrice !== undefined) {
    where.push('best.best_price_cents <= ?');
    params.push(filters.maxPrice);
  }
  if (filters.inStock) {
    where.push('best.in_stock_offer_count > 0');
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderSql = {
    // Relevance is the full-text score when there is a full-text query; otherwise alphabetical.
    relevance: ftQuery ? 'MATCH(p.name, p.brand, p.description) AGAINST (? IN BOOLEAN MODE) DESC, p.name ASC' : 'p.name ASC',
    name: 'p.name ASC',
    price_asc: 'best.best_price_cents IS NULL, best.best_price_cents ASC, p.name ASC',
    price_desc: 'best.best_price_cents IS NULL, best.best_price_cents DESC, p.name ASC',
  }[filters.sort] || 'p.name ASC'; // sort is validated; the fallback is defence in depth
  const orderParams = filters.sort === 'relevance' && ftQuery ? [ftQuery] : [];

  const limit = filters.pageSize;
  const offset = (filters.page - 1) * filters.pageSize;

  const countRows = await query(
    `SELECT COUNT(*) AS total
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     ${BEST_OFFER_JOIN}
     ${whereSql}`,
    params,
  );

  const rows = await query(
    `SELECT p.id, p.slug, p.name, p.brand, p.image_url,
            c.slug AS category_slug, c.name AS category_name,
            best.best_price_cents, best.offer_count, best.in_stock_offer_count
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     ${BEST_OFFER_JOIN}
     ${whereSql}
     ORDER BY ${orderSql}
     LIMIT ? OFFSET ?`,
    [...params, ...orderParams, limit, offset],
  );

  return {
    items: rows.map((row) => mapProductSummary(row, currency)),
    currency,
    country,
    page: filters.page,
    pageSize: filters.pageSize,
    total: Number(countRows[0].total),
  };
}

export async function getProductBySlug(slug, { country } = {}) {
  const rows = await query(
    `SELECT p.id, p.slug, p.name, p.brand, p.gtin, p.description, p.image_url, p.specs,
            c.slug AS category_slug, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.slug = ? LIMIT 1`,
    [slug],
  );
  if (!rows[0]) throw notFound('Product not found');
  const product = rows[0];

  const offers = await getOffersForProduct(product.id, { country });
  return {
    id: Number(product.id),
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    gtin: product.gtin ?? null,
    description: product.description,
    imageUrl: product.image_url,
    specs: parseJson(product.specs),
    category: product.category_slug ? { slug: product.category_slug, name: product.category_name } : null,
    offers,
    country: country || env.market.country,
    offerMaxAgeHours: env.catalogue.offerMaxAgeHours,
  };
}

export async function getOffersForProduct(productId, { country = env.market.country } = {}) {
  const rows = await query(
    `SELECT o.id, o.price_cents, o.currency, o.in_stock, o.last_checked_at,
            r.id AS retailer_id, r.name AS retailer_name, r.slug AS retailer_slug,
            COALESCE(r.country, ?) AS retailer_country
     FROM product_offers o
     JOIN retailers r ON r.id = o.retailer_id
     WHERE o.product_id = ? AND r.is_active = 1 AND ${FRESH_OFFER_CONDITION} AND ${MARKET_CONDITION}
     ORDER BY (o.currency = ?) DESC, o.in_stock DESC, o.price_cents ASC`,
    // Offers for the chosen market only. Its own currency and in-stock offers first, cheapest first:
    // offers[0] is the best price a shopper in that market can act on.
    [env.market.country, productId, env.catalogue.offerMaxAgeHours, env.market.country, country, marketCurrency(country) || env.market.currency],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    priceCents: Number(row.price_cents),
    currency: row.currency,
    inStock: Boolean(row.in_stock),
    lastCheckedAt: row.last_checked_at,
    retailer: { id: Number(row.retailer_id), name: row.retailer_name, slug: row.retailer_slug, country: row.retailer_country },
  }));
}

export async function getProductsForComparison(ids, { country } = {}) {
  const placeholders = ids.map(() => '?').join(',');
  const rows = await query(
    `SELECT p.id, p.slug, p.name, p.brand, p.image_url, p.specs,
            c.slug AS category_slug, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.id IN (${placeholders})`,
    ids,
  );
  const found = new Map(rows.map((row) => [Number(row.id), row]));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw notFound(`Products not found: ${missing.join(', ')}`);

  const products = [];
  for (const id of ids) {
    const row = found.get(id);
    products.push({
      id,
      slug: row.slug,
      name: row.name,
      brand: row.brand,
      imageUrl: row.image_url,
      specs: parseJson(row.specs),
      category: row.category_slug ? { slug: row.category_slug, name: row.category_name } : null,
      offers: await getOffersForProduct(id, { country }),
    });
  }
  return products;
}

export async function getPriceHistory(productSlug, days) {
  const product = await query('SELECT id, name FROM products WHERE slug = ? LIMIT 1', [productSlug]);
  if (!product[0]) throw notFound('Product not found');

  const rows = await query(
    `SELECT o.id AS offer_id, o.currency, r.name AS retailer_name, h.price_cents, h.recorded_at
     FROM price_history h
     JOIN product_offers o ON o.id = h.offer_id
     JOIN retailers r ON r.id = o.retailer_id
     WHERE o.product_id = ? AND h.recorded_at >= (NOW() - INTERVAL ? DAY)
     ORDER BY h.recorded_at ASC`,
    [product[0].id, days],
  );

  return {
    product: { id: Number(product[0].id), name: product[0].name },
    days,
    points: rows.map((row) => ({
      offerId: Number(row.offer_id),
      retailer: row.retailer_name,
      priceCents: Number(row.price_cents),
      // History rows have no currency column; the offer's currency applies (the importer keeps it per offer).
      currency: row.currency,
      recordedAt: row.recorded_at,
    })),
  };
}

export async function listCategories() {
  // productCount includes products in subcategories, so a parent never looks empty when its children are not.
  const rows = await query(
    `WITH RECURSIVE tree AS (
       SELECT id AS root_id, id FROM categories
       UNION ALL
       SELECT tree.root_id, child.id FROM categories child JOIN tree ON child.parent_id = tree.id
     )
     SELECT c.id, c.slug, c.name, c.parent_id, COUNT(p.id) AS product_count
     FROM categories c
     JOIN tree ON tree.root_id = c.id
     LEFT JOIN products p ON p.category_id = tree.id
     GROUP BY c.id, c.slug, c.name, c.parent_id
     ORDER BY c.name ASC`,
  );
  return rows.map((row) => ({
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    parentId: row.parent_id === null ? null : Number(row.parent_id),
    productCount: Number(row.product_count),
  }));
}

export async function listBrands(limit = 50) {
  const rows = await query(
    `SELECT brand, COUNT(*) AS product_count
     FROM products
     WHERE brand IS NOT NULL AND brand <> ''
     GROUP BY brand
     ORDER BY product_count DESC, brand ASC
     LIMIT ?`,
    [limit],
  );
  return rows.map((row) => ({ brand: row.brand, productCount: Number(row.product_count) }));
}

function parseJson(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
}

// Autocomplete: up to `limit` product names and brands from the catalogue that start with the typed words.
// Uses the full-text index when possible; short input (one or two characters) matches name and brand prefixes.
export async function suggestProducts(text, limit = 8) {
  const ftQuery = buildFulltextQuery(text);
  const prefix = `${escapeLike(searchTokens(text).join(' '))}%`;
  const products = ftQuery
    ? await query(
      `SELECT p.slug, p.name FROM products p
       WHERE MATCH(p.name, p.brand, p.description) AGAINST (? IN BOOLEAN MODE)
       ORDER BY MATCH(p.name, p.brand, p.description) AGAINST (? IN BOOLEAN MODE) DESC, p.name ASC
       LIMIT ?`,
      [ftQuery, ftQuery, limit],
    )
    : await query('SELECT p.slug, p.name FROM products p WHERE p.name LIKE ? ORDER BY p.name ASC LIMIT ?', [prefix, limit]);
  const brands = await query(
    `SELECT brand, COUNT(*) AS n FROM products WHERE brand LIKE ? GROUP BY brand ORDER BY n DESC, brand ASC LIMIT 3`,
    [prefix],
  );
  return [
    ...brands.map((b) => ({ type: 'brand', label: b.brand })),
    ...products.map((p) => ({ type: 'product', label: p.name, slug: p.slug })),
  ].slice(0, limit);
}

// Active retailers with the number of products they currently offer (fresh prices only), for the retailer filter.
export async function listRetailers() {
  const rows = await query(
    `SELECT r.slug, r.name, COUNT(DISTINCT o.product_id) AS product_count
     FROM retailers r
     JOIN product_offers o ON o.retailer_id = r.id AND ${FRESH_OFFER_CONDITION}
     WHERE r.is_active = 1
     GROUP BY r.id, r.slug, r.name
     ORDER BY r.name ASC`,
    [env.catalogue.offerMaxAgeHours],
  );
  return rows.map((r) => ({ slug: r.slug, name: r.name, productCount: Number(r.product_count) }));
}
