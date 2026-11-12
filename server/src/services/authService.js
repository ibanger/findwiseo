import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../db/pool.js';
import { env } from '../config/env.js';
import { conflict, unauthorized, forbidden } from '../utils/httpError.js';

export const BCRYPT_ROUNDS = 12;
// Used to keep login timing similar whether or not the email exists. Generated at startup with the same cost factor,
// so the work done for an unknown email matches a real check. A hand-written hash could fail fast and reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', BCRYPT_ROUNDS);

export function publicUser(row) {
  return {
    id: Number(row.id),
    email: row.email,
    displayName: row.display_name,
    emailVerified: Boolean(row.email_verified_at),
    sessionVersion: Number(row.session_version || 0),
    hasPassword: row.password_login_enabled === undefined ? true : Boolean(Number(row.password_login_enabled)),
    googleLinked: Boolean(row.google_sub),
    // Server-side only (removed by clientUser): a suspended account cannot sign in.
    suspended: row.status === 'suspended',
  };
}

// Sent to the browser: no session version.
export function clientUser(user) {
  if (!user) return null;
  const { sessionVersion, suspended, ...rest } = user;
  return rest;
}

const USER_COLUMNS = 'id, email, display_name, email_verified_at, session_version, google_sub, password_login_enabled, status';

export async function registerUser({ email, password, displayName }) {
  const existing = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (existing.length > 0) throw conflict('An account with this email already exists');

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let userId;
  try {
    userId = await withTransaction(async (tx) => {
      const result = await tx.query(
        'INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)',
        [email, passwordHash, displayName],
      );
      await tx.query('INSERT INTO user_preferences (user_id, currency, country) VALUES (?, ?, ?)', [result.insertId, env.market.currency, env.market.country]);
      return result.insertId;
    });
  } catch (error) {
    // Two requests can pass the existence check at the same time. The unique index on email decides the winner.
    if (error.code === 'ER_DUP_ENTRY') throw conflict('An account with this email already exists');
    throw error;
  }

  return { id: Number(userId), email, displayName, emailVerified: false, sessionVersion: 0, hasPassword: true, googleLinked: false };
}

export async function authenticateUser({ email, password }) {
  const rows = await query(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = ? LIMIT 1`, [email]);
  const row = rows[0];
  const hashToCheck = row ? row.password_hash : DUMMY_HASH;
  const valid = await bcrypt.compare(password, hashToCheck);
  // Accounts without a password (created through Google, or disabled when Google proved ownership) cannot use
  // password login. Same message and timing as a wrong password.
  if (!row || !valid || Number(row.password_login_enabled) === 0) throw unauthorized('Invalid email or password');
  // Only after a correct password, so this does not reveal which emails have accounts.
  if (row.status === 'suspended') throw forbidden('This account is suspended. Contact us through the contact page.');
  return publicUser(row);
}

export async function getUserById(id) {
  const rows = await query(`SELECT ${USER_COLUMNS} FROM users WHERE id = ? LIMIT 1`, [id]);
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function updateDisplayName(userId, displayName) {
  await query('UPDATE users SET display_name = ? WHERE id = ?', [displayName, userId]);
  return getUserById(userId);
}
