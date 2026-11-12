import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { unauthorized } from '../utils/httpError.js';

export const AUTH_COOKIE = 'fw_session';

// The session carries the user's session_version (migration 006). Raising that number in the database (password
// reset, account deletion) makes every session signed earlier invalid, on every device.
export function signSession(user) {
  return jwt.sign({ sub: String(user.id), email: user.email, sv: Number(user.sessionVersion || 0) }, env.auth.jwtSecret, {
    expiresIn: env.auth.sessionTtlSeconds,
    algorithm: 'HS256',
  });
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: 'strict',
    path: '/',
    // Same lifetime as the JWT, so the browser drops the cookie when the token expires.
    maxAge: env.auth.sessionTtlSeconds * 1000,
  };
}

// Looks up the current session version. Exported so tests can replace it without a database.
export const sessionStore = {
  async currentVersion(userId) {
    const rows = await query('SELECT session_version, status FROM users WHERE id = ? LIMIT 1', [userId]);
    // null: the account no longer exists, or is suspended. Either way no session is accepted.
    return rows[0] && rows[0].status !== 'suspended' ? Number(rows[0].session_version) : null;
  },
};

// Attaches req.user when a valid, current session cookie is present. Does not reject by itself.
export async function optionalAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return next();
  let payload;
  try {
    payload = jwt.verify(token, env.auth.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return next(); // invalid or expired token: anonymous
  }
  try {
    const version = await sessionStore.currentVersion(Number(payload.sub));
    if (version !== null && version === Number(payload.sv || 0)) {
      req.user = { id: Number(payload.sub), email: payload.email };
      // When this session was signed (seconds). Used for actions that need a recent sign-in.
      Object.defineProperty(req.user, 'issuedAt', { value: Number(payload.iat), enumerable: false });
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

// Rejects requests that have no authenticated user.
export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized());
  return next();
}
