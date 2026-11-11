import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { notFound } from '../utils/httpError.js';
import { getOutboundUrl } from './retailerIntegrations/index.js';

// A plain SHA-256 of an IPv4 address can be reversed by hashing all 2^32 addresses. A keyed HMAC cannot,
// without the server secret. The key is derived from JWT_SECRET with a fixed label, so no new setting is needed
// and the session-signing key itself is never used directly for another purpose.
const IP_HASH_KEY = crypto.createHash('sha256').update(`findwiseo:click-ip-hash:${env.auth.jwtSecret}`).digest();

export function hashIp(ip) {
  return ip ? crypto.createHmac('sha256', IP_HASH_KEY).update(String(ip)).digest('hex') : null;
}

// Records an outbound click and returns the URL to redirect to.
// Affiliate links are applied only by an approved retailer adapter; otherwise the plain retailer product URL is used.
export async function recordOfferClick({ offerId, userId, ip, userAgent }) {
  const rows = await query(
    `SELECT o.id, o.product_url, r.slug AS retailer_slug
     FROM product_offers o
     JOIN retailers r ON r.id = o.retailer_id
     WHERE o.id = ? AND r.is_active = 1 LIMIT 1`,
    [offerId],
  );
  const offer = rows[0];
  if (!offer) throw notFound('Offer not found');

  const ipHash = hashIp(ip);
  await query(
    'INSERT INTO affiliate_clicks (user_id, offer_id, ip_hash, user_agent) VALUES (?, ?, ?, ?)',
    [userId ?? null, offerId, ipHash, userAgent ? userAgent.slice(0, 300) : null],
  );

  return getOutboundUrl({ retailerSlug: offer.retailer_slug, productUrl: offer.product_url });
}
