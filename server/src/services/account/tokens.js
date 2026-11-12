import crypto from 'node:crypto';
import { query as defaultQuery } from '../../db/pool.js';
import { env } from '../../config/env.js';

// One-time tokens (email verification, password reset). The raw token goes only into the emailed link;
// the database stores its SHA-256 hash, so a database leak cannot be turned into working links.
export const TOKEN_TTL_MINUTES = { verify_email: 24 * 60, reset_password: 60 };

export const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

export async function createToken(userId, purpose, run = defaultQuery) {
  const raw = crypto.randomBytes(32).toString('base64url');
  // A new token replaces any unused one for the same purpose.
  await run('UPDATE auth_tokens SET used_at = NOW() WHERE user_id = ? AND purpose = ? AND used_at IS NULL', [userId, purpose]);
  await run(
    'INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at) VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE)',
    [userId, purpose, hashToken(raw), TOKEN_TTL_MINUTES[purpose]],
  );
  return raw;
}

// Marks the token used and returns its user id, or null when it is unknown, expired, already used or of another
// purpose. The UPDATE is the check, so a token can never be used twice, even by two requests at once.
export async function consumeToken(raw, purpose, run = defaultQuery) {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 200) return null;
  const hash = hashToken(raw);
  const result = await run(
    'UPDATE auth_tokens SET used_at = NOW() WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW()',
    [hash, purpose],
  );
  if (Number(result.affectedRows) !== 1) return null;
  const rows = await run('SELECT user_id FROM auth_tokens WHERE token_hash = ?', [hash]);
  return rows[0] ? Number(rows[0].user_id) : null;
}

// Unsubscribe links must work without logging in, so they carry a signature instead of a stored token:
// HMAC of the user id with a key derived from JWT_SECRET. They do not expire, as the law expects for unsubscribe.
const UNSUBSCRIBE_KEY = crypto.createHash('sha256').update(`findwiseo:unsubscribe:${env.auth.jwtSecret}`).digest();

export function unsubscribeSignature(userId) {
  return crypto.createHmac('sha256', UNSUBSCRIBE_KEY).update(`alerts:${Number(userId)}`).digest('base64url');
}

export function verifyUnsubscribeSignature(userId, signature) {
  const id = Number(userId);
  if (!Number.isInteger(id) || id <= 0 || typeof signature !== 'string') return false;
  const expected = Buffer.from(unsubscribeSignature(id));
  const given = Buffer.from(signature);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export function unsubscribeUrl(userId) {
  return `${env.appUrl}/unsubscribe?u=${Number(userId)}&t=${unsubscribeSignature(userId)}`;
}
