import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { notFound } from '../utils/httpError.js';
import { getOutboundUrl } from './retailerIntegrations/index.js';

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

  const ipHash = ip ? crypto.createHash('sha256').update(ip).digest('hex') : null;
  await query(
    'INSERT INTO affiliate_clicks (user_id, offer_id, ip_hash, user_agent) VALUES (?, ?, ?, ?)',
    [userId ?? null, offerId, ipHash, userAgent ? userAgent.slice(0, 300) : null],
  );

  return getOutboundUrl({ retailerSlug: offer.retailer_slug, productUrl: offer.product_url });
}
