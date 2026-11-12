import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../../db/pool.js';
import { unauthorized, badRequest } from '../../utils/httpError.js';
import { createToken, consumeToken, verifyUnsubscribeSignature } from './tokens.js';
import { queueEmail } from '../notificationService.js';
import { verifyEmailMessage, passwordResetMessage } from '../notifications/templates.js';
import { BCRYPT_ROUNDS } from '../authService.js';

// ---------- Email verification ----------

export async function sendVerificationEmail(userId) {
  const [user] = await query('SELECT id, display_name, email_verified_at FROM users WHERE id = ?', [userId]);
  if (!user || user.email_verified_at) return false;
  const token = await createToken(user.id, 'verify_email');
  await queueEmail({ userId: user.id, ...verifyEmailMessage({ displayName: user.display_name, token }) });
  return true;
}

export async function verifyEmail(token) {
  const userId = await consumeToken(token, 'verify_email');
  if (!userId) throw badRequest('This verification link is invalid or has expired. Request a new one from your profile.');
  await query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?', [userId]);
  return { userId };
}

// ---------- Password reset ----------

// Always resolves the same way, whether or not the email has an account, so the response reveals nothing.
export async function requestPasswordReset(email) {
  const [user] = await query('SELECT id, display_name FROM users WHERE email = ? LIMIT 1', [email]);
  if (!user) return;
  const token = await createToken(user.id, 'reset_password');
  await queueEmail({ userId: user.id, ...passwordResetMessage({ displayName: user.display_name, token }) });
}

// Sets the new password and signs the account out everywhere by raising session_version.
// Opening the link proves control of the inbox, so the email also counts as verified.
export async function resetPassword(token, password) {
  const userId = await consumeToken(token, 'reset_password');
  if (!userId) throw badRequest('This reset link is invalid or has expired. Ask for a new one.');
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await query(
    `UPDATE users SET password_hash = ?, password_login_enabled = 1, session_version = session_version + 1,
       email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?`,
    [hash, userId],
  );
  await query("UPDATE auth_tokens SET used_at = NOW() WHERE user_id = ? AND purpose = 'reset_password' AND used_at IS NULL", [userId]);
  return { userId };
}

// ---------- Notification preferences ----------

export async function unsubscribeFromAlerts(userId, signature) {
  if (!verifyUnsubscribeSignature(userId, signature)) throw badRequest('This unsubscribe link is not valid.');
  await query(
    `INSERT INTO user_preferences (user_id, email_notifications) VALUES (?, 0) AS new
     ON DUPLICATE KEY UPDATE email_notifications = 0`,
    [Number(userId)],
  );
}

// ---------- Data export and deletion ----------

// Everything findwiseo holds that is linked to this account, as JSON. Password hashes and token hashes are left out.
export async function exportAccountData(userId) {
  const [user] = await query('SELECT id, email, display_name, email_verified_at, created_at, updated_at FROM users WHERE id = ?', [userId]);
  if (!user) throw unauthorized();
  const [preferences] = await query('SELECT currency, country, email_notifications, updated_at FROM user_preferences WHERE user_id = ?', [userId]);
  const wishlist = await query(
    'SELECT p.slug, p.name, w.created_at FROM wishlist_items w JOIN products p ON p.id = w.product_id WHERE w.user_id = ? ORDER BY w.created_at',
    [userId],
  );
  const alerts = await query(
    `SELECT p.slug, p.name, a.target_price_cents, a.currency, a.is_active, a.created_at, a.last_notified_at, a.last_notified_price_cents
     FROM price_alerts a JOIN products p ON p.id = a.product_id WHERE a.user_id = ? ORDER BY a.created_at`,
    [userId],
  );
  const clicks = await query(
    `SELECT c.clicked_at, p.slug AS product, r.name AS retailer, c.network, c.affiliated
     FROM affiliate_clicks c JOIN product_offers o ON o.id = c.offer_id JOIN products p ON p.id = o.product_id
     JOIN retailers r ON r.id = o.retailer_id WHERE c.user_id = ? ORDER BY c.clicked_at`,
    [userId],
  );
  const messages = await query('SELECT kind, subject, status, created_at, sent_at FROM notification_outbox WHERE user_id = ? ORDER BY created_at', [userId]);
  return {
    exportedAt: new Date().toISOString(),
    account: {
      email: user.email,
      displayName: user.display_name,
      emailVerifiedAt: user.email_verified_at,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    },
    preferences: preferences || null,
    wishlist,
    priceAlerts: alerts,
    outboundClicks: clicks,
    emailsSent: messages,
    notes: [
      'Outbound clicks record the time, product and retailer. Your IP address is stored only as a keyed one-way hash, which is not included.',
      'Email bodies are not included because some contain one-time links.',
    ],
  };
}

// Permanently deletes the account after re-checking the password. Wishlist, alerts, preferences and tokens are
// removed with it (ON DELETE CASCADE). Click records are kept without the user link (ON DELETE SET NULL), and
// queued or sent emails to the account are deleted because they contain the address.
// Accounts without a password (Google sign-in) confirm by typing DELETE, and only within 15 minutes of signing in,
// so a session left open on a shared computer cannot be used to delete the account later.
export const RECENT_SIGN_IN_SECONDS = 15 * 60;

export async function deleteAccount(userId, password, { confirm, sessionIssuedAt } = {}) {
  const [user] = await query('SELECT id, password_hash, password_login_enabled FROM users WHERE id = ?', [userId]);
  if (!user) throw unauthorized();
  if (Number(user.password_login_enabled) === 0) {
    if (confirm !== 'DELETE') throw badRequest('Type DELETE to confirm');
    const age = Math.floor(Date.now() / 1000) - Number(sessionIssuedAt || 0);
    if (!sessionIssuedAt || age > RECENT_SIGN_IN_SECONDS) throw unauthorized('For your security, sign in again (with Google) and then delete your account within 15 minutes');
  } else if (!password || !(await bcrypt.compare(password, user.password_hash))) {
    throw unauthorized('Password is incorrect');
  }
  await withTransaction(async (tx) => {
    await tx.query('DELETE FROM notification_outbox WHERE user_id = ?', [userId]);
    await tx.query('DELETE FROM users WHERE id = ?', [userId]);
  });
}
