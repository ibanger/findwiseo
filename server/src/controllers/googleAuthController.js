import { AUTH_COOKIE, sessionCookieOptions, signSession } from '../middleware/auth.js';
import { log } from '../middleware/requestLog.js';
import {
  isGoogleConfigured, startAuthorization, readState, checkState, exchangeCode, verifyIdToken,
  GoogleAuthError, STATE_COOKIE, STATE_COOKIE_PATH, stateCookieOptions,
} from '../services/oauth/google.js';
import { resolveGoogleUser } from '../services/oauth/googleAccounts.js';

// Which sign-in methods the login and sign-up pages should offer.
export function providers(req, res) {
  res.set('Cache-Control', 'no-store').json({ google: isGoogleConfigured() });
}

// Step 1: GET /api/auth/google?returnTo=/path. Sets the signed state cookie and sends the browser to Google.
export function start(req, res) {
  if (!isGoogleConfigured()) return res.redirect(303, '/login?error=google_unavailable');
  const { url, cookie } = startAuthorization({ returnTo: req.query.returnTo });
  res.cookie(STATE_COOKIE, cookie, stateCookieOptions());
  res.set('Cache-Control', 'no-store');
  return res.redirect(302, url);
}

// Step 2: GET /api/auth/google/callback?code=...&state=... (or ?error=access_denied).
// Always ends with a redirect to a clean URL, as Google recommends, so the code never stays in the address bar.
export async function callback(req, res) {
  const stored = readState(req.cookies?.[STATE_COOKIE]);
  // The state cookie works once, whatever happens next.
  res.clearCookie(STATE_COOKIE, { path: STATE_COOKIE_PATH, httpOnly: true, secure: stateCookieOptions().secure, sameSite: 'lax' });
  res.set('Cache-Control', 'no-store');
  const fail = (code) => res.redirect(303, `/login?error=${encodeURIComponent(code)}`);

  if (!isGoogleConfigured()) return fail('google_unavailable');
  if (typeof req.query.error === 'string') return fail(req.query.error === 'access_denied' ? 'google_cancelled' : 'google_failed');
  // Login CSRF protection: the callback must come back to the same browser, with the state Google was given.
  if (!stored || !checkState(stored, req.query.state)) return fail('google_state');
  if (typeof req.query.code !== 'string' || req.query.code.length < 10 || req.query.code.length > 2048) return fail('google_failed');

  try {
    const idToken = await exchangeCode({ code: req.query.code, verifier: stored.v });
    const claims = await verifyIdToken(idToken, { nonce: stored.n });
    const { user, outcome } = await resolveGoogleUser(claims);
    if (user.suspended) {
      log('warn', 'google sign-in refused', { reqId: req.id, code: 'account_suspended', userId: user.id });
      return fail('account_suspended');
    }
    res.cookie(AUTH_COOKIE, signSession(user), sessionCookieOptions());
    // Outcome only: no email, sub, code or token in logs.
    log('info', 'google sign-in', { reqId: req.id, outcome, userId: user.id });
    return res.redirect(303, stored.r || '/dashboard');
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      log('warn', 'google sign-in refused', { reqId: req.id, code: error.code, reason: error.message });
      return fail(error.code);
    }
    log('error', 'google sign-in error', { reqId: req.id, error: error.message });
    return fail('google_failed');
  }
}
