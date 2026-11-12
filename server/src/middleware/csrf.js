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

// Server-to-server postbacks from affiliate networks carry no browser cookies, so CSRF does not apply to them.
// They authenticate with a shared secret instead (see controllers/affiliateController.js).
const CSRF_EXEMPT_PREFIXES = ['/webhooks/'];

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const path = typeof req.path === 'string' ? req.path : '';
  if (CSRF_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) return next();
  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get('x-csrf-token');
  if (typeof cookieToken !== 'string' || typeof headerToken !== 'string') {
    return next(forbidden('Invalid or missing CSRF token'));
  }
  // Compare byte lengths, not string lengths: a multi-byte header of the same character count would make
  // timingSafeEqual throw, turning a forged request into a 500 instead of a 403.
  const cookieBytes = Buffer.from(cookieToken);
  const headerBytes = Buffer.from(headerToken);
  if (cookieBytes.length === 0 || cookieBytes.length !== headerBytes.length) {
    return next(forbidden('Invalid or missing CSRF token'));
  }
  const match = crypto.timingSafeEqual(cookieBytes, headerBytes);
  if (!match) return next(forbidden('Invalid or missing CSRF token'));
  return next();
}
