import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { unauthorized } from '../utils/httpError.js';

export const AUTH_COOKIE = 'fw_session';

export function signSession(user) {
  return jwt.sign({ sub: String(user.id), email: user.email }, env.auth.jwtSecret, {
    expiresIn: env.auth.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: 'strict',
    path: '/',
    maxAge: 2 * 60 * 60 * 1000,
  };
}

// Attaches req.user when a valid session cookie is present. Does not reject by itself.
export function optionalAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.auth.jwtSecret, { algorithms: ['HS256'] });
    req.user = { id: Number(payload.sub), email: payload.email };
  } catch {
    // Invalid or expired token: treat as anonymous.
  }
  return next();
}

// Rejects requests that have no authenticated user.
export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized());
  return next();
}
