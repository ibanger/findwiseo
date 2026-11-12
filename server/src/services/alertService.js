import { query as defaultQuery } from '../db/pool.js';
import { env } from '../config/env.js';
import { FRESH_OFFER_CONDITION } from './productService.js';
import { queueEmail } from './notificationService.js';
import { priceAlertMessage } from './notifications/templates.js';
import { unsubscribeUrl } from './account/tokens.js';

// Price-drop alerts. Run after every catalogue import or feed sync (npm run alerts:check).
//
// An alert is notified when the lowest FRESH, IN-STOCK offer in the alert's currency, from an active retailer, is at
// or below the target. To avoid repeat emails, it is notified again only when the price falls below the price last
// notified; once the price climbs back above the target, the next drop to the target notifies again.
// Emails go only to users with a verified address who have not turned alert emails off.
export async function checkPriceAlerts({ run = defaultQuery } = {}) {
  const rows = await run(
    `SELECT a.id, a.user_id, a.target_price_cents, a.currency, a.last_notified_price_cents,
            u.display_name, u.email_verified_at, COALESCE(pref.email_notifications, 1) AS email_notifications,
            p.name AS product_name, p.slug AS product_slug,
            best.price_cents, best.retailer_name, best.last_checked_at
     FROM price_alerts a
     JOIN users u ON u.id = a.user_id
     LEFT JOIN user_preferences pref ON pref.user_id = a.user_id
     JOIN products p ON p.id = a.product_id
     LEFT JOIN LATERAL (
       SELECT o.price_cents, r.name AS retailer_name, o.last_checked_at
       FROM product_offers o
       JOIN retailers r ON r.id = o.retailer_id AND r.is_active = 1
       WHERE o.product_id = a.product_id AND o.currency = a.currency AND o.in_stock = 1 AND ${FRESH_OFFER_CONDITION}
       ORDER BY o.price_cents ASC
       LIMIT 1
     ) best ON TRUE
     WHERE a.is_active = 1`,
    [env.catalogue.offerMaxAgeHours],
  );

  const summary = { checked: rows.length, notified: 0, reset: 0, skippedUnverified: 0, skippedOptedOut: 0 };
  for (const a of rows) {
    const price = a.price_cents === null || a.price_cents === undefined ? null : Number(a.price_cents);
    const target = Number(a.target_price_cents);
    const last = a.last_notified_price_cents === null ? null : Number(a.last_notified_price_cents);

    if (price === null || price > target) {
      // Above target (or no current offer): forget the last notification so the next drop notifies again.
      if (last !== null) {
        await run('UPDATE price_alerts SET last_notified_price_cents = NULL WHERE id = ?', [a.id]);
        summary.reset += 1;
      }
      continue;
    }
    if (last !== null && price >= last) continue; // already told about this price or a lower one

    if (!a.email_verified_at) { summary.skippedUnverified += 1; continue; }
    if (!Number(a.email_notifications)) { summary.skippedOptedOut += 1; continue; }

    await queueEmail({
      userId: a.user_id,
      ...priceAlertMessage({
        displayName: a.display_name,
        productName: a.product_name,
        productSlug: a.product_slug,
        priceCents: price,
        currency: a.currency,
        targetCents: target,
        retailerName: a.retailer_name,
        checkedAt: a.last_checked_at,
        unsubscribeLink: unsubscribeUrl(a.user_id),
      }),
    }, run);
    await run('UPDATE price_alerts SET last_notified_price_cents = ?, last_notified_at = NOW() WHERE id = ?', [price, a.id]);
    summary.notified += 1;
  }
  return summary;
}
