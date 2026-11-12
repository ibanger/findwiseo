import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { conflict, notFound } from '../utils/httpError.js';
import { BEST_OFFER_JOIN, bestOfferParams } from './productService.js';

// Wishlist, price alerts, preferences and deals. Every query is scoped to the authenticated user where relevant.

export async function getWishlist(userId) {
  // Same best-price rule as search: one currency, active retailers, in-stock offers.
  const currency = env.market.currency;
  const rows = await query(
    `SELECT w.id, w.created_at, p.id AS product_id, p.slug, p.name, p.brand, p.image_url,
            best.best_price_cents
     FROM wishlist_items w
     JOIN products p ON p.id = w.product_id
     ${BEST_OFFER_JOIN}
     WHERE w.user_id = ?
     ORDER BY w.created_at DESC`,
    [...bestOfferParams(currency), userId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    productId: Number(row.product_id),
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    imageUrl: row.image_url,
    bestPriceCents: row.best_price_cents === null || row.best_price_cents === undefined ? null : Number(row.best_price_cents),
    currency,
    addedAt: row.created_at,
  }));
}

export async function addToWishlist(userId, productId) {
  const product = await query('SELECT id FROM products WHERE id = ? LIMIT 1', [productId]);
  if (!product[0]) throw notFound('Product not found');
  try {
    await query('INSERT INTO wishlist_items (user_id, product_id) VALUES (?, ?)', [userId, productId]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw conflict('Product is already in your wishlist');
    throw error;
  }
}

export async function removeFromWishlist(userId, productId) {
  const result = await query('DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?', [userId, productId]);
  if (result.affectedRows === 0) throw notFound('Wishlist item not found');
}

export async function listAlerts(userId) {
  const rows = await query(
    `SELECT a.id, a.target_price_cents, a.currency, a.is_active, a.created_at, a.last_notified_at, a.last_notified_price_cents,
            p.id AS product_id, p.slug, p.name
     FROM price_alerts a
     JOIN products p ON p.id = a.product_id
     WHERE a.user_id = ?
     ORDER BY a.created_at DESC`,
    [userId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    productId: Number(row.product_id),
    productSlug: row.slug,
    productName: row.name,
    targetPriceCents: Number(row.target_price_cents),
    currency: row.currency,
    isActive: Boolean(row.is_active),
    lastNotifiedAt: row.last_notified_at ?? null,
    lastNotifiedPriceCents: row.last_notified_price_cents === null || row.last_notified_price_cents === undefined ? null : Number(row.last_notified_price_cents),
    createdAt: row.created_at,
  }));
}

export async function createAlert(userId, productId, targetPriceCents, currency = env.market.currency) {
  const product = await query('SELECT id FROM products WHERE id = ? LIMIT 1', [productId]);
  if (!product[0]) throw notFound('Product not found');
  const result = await query(
    'INSERT INTO price_alerts (user_id, product_id, target_price_cents, currency) VALUES (?, ?, ?, ?)',
    [userId, productId, targetPriceCents, currency],
  );
  return { id: Number(result.insertId) };
}

export async function deleteAlert(userId, alertId) {
  const result = await query('DELETE FROM price_alerts WHERE id = ? AND user_id = ?', [alertId, userId]);
  if (result.affectedRows === 0) throw notFound('Price alert not found');
}

export async function getPreferences(userId) {
  const rows = await query(
    'SELECT currency, country, email_notifications FROM user_preferences WHERE user_id = ? LIMIT 1',
    [userId],
  );
  const row = rows[0] || { currency: env.market.currency, country: env.market.country, email_notifications: 1 };
  return {
    currency: row.currency,
    country: row.country,
    emailNotifications: Boolean(row.email_notifications),
  };
}

export async function updatePreferences(userId, changes) {
  const sets = [];
  const params = [];
  if (changes.currency !== undefined) {
    sets.push('currency = ?');
    params.push(changes.currency);
  }
  if (changes.country !== undefined) {
    sets.push('country = ?');
    params.push(changes.country);
  }
  if (changes.emailNotifications !== undefined) {
    sets.push('email_notifications = ?');
    params.push(changes.emailNotifications ? 1 : 0);
  }
  if (sets.length) {
    await query(
      `INSERT INTO user_preferences (user_id, currency, country, email_notifications)
       VALUES (?, COALESCE(?, ?), COALESCE(?, ?), COALESCE(?, 1))
       ON DUPLICATE KEY UPDATE ${sets.join(', ')}`,
      [userId, changes.currency ?? null, env.market.currency, changes.country ?? null, env.market.country,
        changes.emailNotifications === undefined ? null : changes.emailNotifications ? 1 : 0, ...params],
    );
  }
  return getPreferences(userId);
}

export async function listActiveCoupons(limit = 100) {
  const rows = await query(
    `SELECT c.id, c.code, c.description, c.discount_text, c.expires_at, c.offer_type, c.tracking_url, c.source, c.verification_status,
            r.name AS retailer_name, r.slug AS retailer_slug, r.website_url
     FROM coupons c
     JOIN retailers r ON r.id = c.retailer_id
     WHERE c.is_active = 1 AND r.is_active = 1 AND c.verification_status <> 'rejected'
       AND (c.expires_at IS NULL OR c.expires_at > NOW())
       AND (c.starts_at IS NULL OR c.starts_at <= NOW())
     ORDER BY c.expires_at IS NULL, c.expires_at ASC
     LIMIT ?`,
    [limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    code: row.code,
    description: row.description,
    discountText: row.discount_text,
    expiresAt: row.expires_at,
    offerType: row.offer_type ?? null,
    // Affiliate link supplied by the network for this offer (https only, checked at sync time).
    trackingUrl: row.tracking_url ?? null,
    source: row.source ?? null,
    // True only when a person on the FINDWISEO team checked this coupon (admin panel). Network coupons start unverified.
    verified: row.verification_status === 'verified',
    retailer: { name: row.retailer_name, slug: row.retailer_slug, websiteUrl: row.website_url },
  }));
}
