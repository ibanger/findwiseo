import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { forbidden } from '../utils/httpError.js';

// Double-submit cookie CSRF protection.
// GET /api/csrf sets a random cookie and returns the same value. State-changing requests must echo it in X-CSRF-Token.
export const CSRF_COOKIE = 'fw_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function issueCsrfToken(req, res) {
  // Reuse the existing token so a second tab or reload does not invalidate the first one.
  const existing = req.cookies?.[CSRF_COOKIE];
  if (typeof existing === 'string' && /^[a-f0-9]{64}$/.test(existing)) {
    return existing;
  }
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    secure: env.auth.cookieSecure,
    sameSite: 'strict',
    path: '/',
  });
  return token;
}

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length) {
    return next(forbidden('Invalid or missing CSRF token'));
  }
  const match = crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken));
  if (!match) return next(forbidden('Invalid or missing CSRF token'));
  return next();
}
