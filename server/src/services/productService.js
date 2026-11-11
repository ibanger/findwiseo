import { query } from '../db/pool.js';
import { notFound } from '../utils/httpError.js';

// Best (lowest) current offer per product, used for list prices and sorting.
const BEST_OFFER_JOIN = `
  LEFT JOIN (
    SELECT product_id, MIN(price_cents) AS best_price_cents, COUNT(*) AS offer_count
    FROM product_offers
    GROUP BY product_id
  ) best ON best.product_id = p.id
`;

function mapProductSummary(row) {
  return {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    imageUrl: row.image_url,
    category: row.category_slug ? { slug: row.category_slug, name: row.category_name } : null,
    bestPriceCents: row.best_price_cents === null ? null : Number(row.best_price_cents),
    offerCount: Number(row.offer_count || 0),
  };
}

export async function searchProducts(filters) {
  const where = [];
  const params = [];

  if (filters.q) {
    where.push('(p.name LIKE ? OR p.brand LIKE ?)');
    const like = `%${filters.q}%`;
    params.push(like, like);
  }
  if (filters.category) {
    where.push('c.slug = ?');
    params.push(filters.category);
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

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderSql = {
    relevance: 'p.name ASC',
    name: 'p.name ASC',
    price_asc: 'best.best_price_cents IS NULL, best.best_price_cents ASC',
    price_desc: 'best.best_price_cents IS NULL, best.best_price_cents DESC',
  }[filters.sort];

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
            best.best_price_cents, best.offer_count
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     ${BEST_OFFER_JOIN}
     ${whereSql}
     ORDER BY ${orderSql}
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  return {
    items: rows.map(mapProductSummary),
    page: filters.page,
    pageSize: filters.pageSize,
    total: Number(countRows[0].total),
  };
}

export async function getProductBySlug(slug) {
  const rows = await query(
    `SELECT p.id, p.slug, p.name, p.brand, p.description, p.image_url, p.specs,
            c.slug AS category_slug, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.slug = ? LIMIT 1`,
    [slug],
  );
  if (!rows[0]) throw notFound('Product not found');
  const product = rows[0];

  const offers = await getOffersForProduct(product.id);
  return {
    id: Number(product.id),
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    description: product.description,
    imageUrl: product.image_url,
    specs: parseJson(product.specs),
    category: product.category_slug ? { slug: product.category_slug, name: product.category_name } : null,
    offers,
  };
}

export async function getOffersForProduct(productId) {
  const rows = await query(
    `SELECT o.id, o.price_cents, o.currency, o.in_stock, o.last_checked_at,
            r.id AS retailer_id, r.name AS retailer_name, r.slug AS retailer_slug
     FROM product_offers o
     JOIN retailers r ON r.id = o.retailer_id
     WHERE o.product_id = ? AND r.is_active = 1
     ORDER BY o.price_cents ASC`,
    [productId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    priceCents: Number(row.price_cents),
    currency: row.currency,
    inStock: Boolean(row.in_stock),
    lastCheckedAt: row.last_checked_at,
    retailer: { id: Number(row.retailer_id), name: row.retailer_name, slug: row.retailer_slug },
  }));
}

export async function getProductsForComparison(ids) {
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
      offers: await getOffersForProduct(id),
    });
  }
  return products;
}

export async function getPriceHistory(productSlug, days) {
  const product = await query('SELECT id, name FROM products WHERE slug = ? LIMIT 1', [productSlug]);
  if (!product[0]) throw notFound('Product not found');

  const rows = await query(
    `SELECT o.id AS offer_id, r.name AS retailer_name, h.price_cents, h.recorded_at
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
      recordedAt: row.recorded_at,
    })),
  };
}

export async function listCategories() {
  const rows = await query(
    `SELECT c.id, c.slug, c.name, c.parent_id, COUNT(p.id) AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id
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
