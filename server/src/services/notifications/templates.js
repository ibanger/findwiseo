import { env } from '../../config/env.js';

// Plain-text emails. Every figure in an alert comes from the database row that triggered it.
const SIGN_OFF = '\n\n- findwiseo\nShop smarter. Decide better.';

const money = (cents, currency) => new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency }).format(cents / 100);

export function verifyEmailMessage({ displayName, token }) {
  return {
    kind: 'verify-email',
    subject: 'Confirm your email address for findwiseo',
    body: `Hello ${displayName},\n\nPlease confirm your email address so we can send you price alerts:\n${env.appUrl}/verify-email?token=${encodeURIComponent(token)}\n\nThis link works for 24 hours. If you did not create a findwiseo account, ignore this email.${SIGN_OFF}`,
  };
}

export function passwordResetMessage({ displayName, token }) {
  return {
    kind: 'password-reset',
    subject: 'Reset your findwiseo password',
    body: `Hello ${displayName},\n\nSomeone asked to reset the password for this account. To choose a new password, open:\n${env.appUrl}/reset-password?token=${encodeURIComponent(token)}\n\nThis link works for 1 hour and can be used once. If you did not ask for this, ignore this email: your password stays the same.${SIGN_OFF}`,
  };
}

export function priceAlertMessage({ displayName, productName, productSlug, priceCents, currency, targetCents, retailerName, checkedAt, unsubscribeLink }) {
  return {
    kind: 'price-alert',
    subject: `Price alert: ${productName} is now ${money(priceCents, currency)}`,
    body: `Hello ${displayName},\n\n${productName} is ${money(priceCents, currency)} at ${retailerName}, at or below your target of ${money(targetCents, currency)}.\nPrice checked: ${new Date(checkedAt).toUTCString()}\n\nSee all current offers:\n${env.appUrl}/product/${encodeURIComponent(productSlug)}\n\nPrices change quickly. Please confirm the price on the retailer's site before you buy.\n\nStop price alert emails: ${unsubscribeLink}${SIGN_OFF}`,
  };
}
