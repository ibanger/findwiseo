import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../../db/pool.js';
import { env } from '../../config/env.js';
import { BCRYPT_ROUNDS, publicUser } from '../authService.js';
import { GoogleAuthError } from './google.js';

// Turns verified Google ID token claims into a findwiseo user. Google's guidance: "Use sub ... as the
// unique-identifier key for the user" and "Don't use the email field as a unique identifier". So:
//
// 1. A user already linked to this sub signs in. Nothing else is looked at.
// 2. Otherwise Google must report email_verified = true, or sign-in is refused.
// 3. An account with that email that is linked to a DIFFERENT Google account is never taken over (conflict).
// 4. An account with that email and no Google link is linked to this sub. If that account never confirmed its email,
//    someone else may have registered the address with a password ("pre-account hijacking"), so that password is
//    disabled and every existing session is signed out; Google has now proved who owns the inbox.
// 5. Otherwise a new account is created: email confirmed, no usable password (a password can be set later with
//    "Forgot password").

const USER_COLUMNS = 'id, email, display_name, email_verified_at, session_version, google_sub, password_login_enabled, status';

const emailVerified = (claims) => claims.email_verified === true || claims.email_verified === 'true';

function displayNameFrom(claims, email) {
  const name = typeof claims.name === 'string' ? claims.name.trim() : '';
  return (name || email.split('@')[0]).slice(0, 120);
}

// A bcrypt hash of 32 random bytes nobody knows: the column stays NOT NULL and password login cannot succeed.
const unusablePasswordHash = () => bcrypt.hash(crypto.randomBytes(32).toString('base64url'), BCRYPT_ROUNDS);

export async function resolveGoogleUser(claims) {
  const bySub = await query(`SELECT ${USER_COLUMNS} FROM users WHERE google_sub = ? LIMIT 1`, [claims.sub]);
  if (bySub[0]) return { user: publicUser(bySub[0]), outcome: 'signed-in' };

  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!email || email.length > 255 || !email.includes('@')) throw new GoogleAuthError('google_email_unverified', 'Google returned no email address');
  if (!emailVerified(claims)) throw new GoogleAuthError('google_email_unverified', 'Google has not verified this email address');

  const byEmail = await query(`SELECT ${USER_COLUMNS} FROM users WHERE email = ? LIMIT 1`, [email]);
  const existing = byEmail[0];
  if (existing) {
    if (existing.google_sub && existing.google_sub !== claims.sub) {
      throw new GoogleAuthError('google_conflict', 'This email belongs to an account linked to a different Google account');
    }
    if (existing.email_verified_at) {
      await query('UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL', [claims.sub, existing.id]);
      const [row] = await query(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [existing.id]);
      return { user: publicUser(row), outcome: 'linked' };
    }
    const hash = await unusablePasswordHash();
    await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE users SET google_sub = ?, email_verified_at = NOW(), password_hash = ?, password_login_enabled = 0,
           session_version = session_version + 1
         WHERE id = ? AND google_sub IS NULL`,
        [claims.sub, hash, existing.id],
      );
      await tx.query('UPDATE auth_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [existing.id]);
    });
    const [row] = await query(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [existing.id]);
    return { user: publicUser(row), outcome: 'linked-unconfirmed-account' };
  }

  const hash = await unusablePasswordHash();
  try {
    const id = await withTransaction(async (tx) => {
      const result = await tx.query(
        `INSERT INTO users (email, google_sub, password_hash, password_login_enabled, display_name, email_verified_at)
         VALUES (?, ?, ?, 0, ?, NOW())`,
        [email, claims.sub, hash, displayNameFrom(claims, email)],
      );
      await tx.query('INSERT INTO user_preferences (user_id, currency, country) VALUES (?, ?, ?)', [result.insertId, env.market.currency, env.market.country]);
      return result.insertId;
    });
    const [row] = await query(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [id]);
    return { user: publicUser(row), outcome: 'created' };
  } catch (error) {
    // Two sign-ins at the same moment: the unique indexes decide; the second one simply signs in.
    if (error.code === 'ER_DUP_ENTRY') return resolveGoogleUser(claims);
    throw error;
  }
}
