import crypto from 'node:crypto';
import { env } from '../../config/env.js';

// Google Sign-In: OAuth 2.0 authorization code flow with PKCE (S256), state and nonce, following
// https://developers.google.com/identity/openid-connect/openid-connect and the discovery document at
// https://accounts.google.com/.well-known/openid-configuration (both read 2026-11-12).
//
// Secrets: the client secret is sent only to Google's token endpoint, in the POST body, from the server.
// Codes, tokens and the PKCE verifier are never logged; request logs drop query strings (middleware/requestLog.js).

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export const STATE_COOKIE = 'fw_oauth_google';
export const STATE_COOKIE_PATH = '/api/auth/google';
const STATE_TTL_SECONDS = 600;
const CLOCK_SKEW_SECONDS = 60;

export class GoogleAuthError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code; // short code shown to the browser as ?error=<code>; never contains details
  }
}

let fetchImpl = (...args) => fetch(...args);
// Tests replace Google's endpoints with a local double.
export function setGoogleFetchForTests(impl) {
  fetchImpl = impl || ((...args) => fetch(...args));
  jwksCache = { keys: new Map(), expiresAt: 0 };
}

export const isGoogleConfigured = () => Boolean(env.google.clientId && env.google.clientSecret);

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// ---------- Return path ----------

// Only a path on this site may follow sign-in: no scheme, no host, no "//" or "/\" that browsers treat as a host.
export function safeReturnPath(value) {
  const path = typeof value === 'string' ? value.trim() : '';
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\') || path.length > 300) return '/dashboard';
  if (/[\u0000-\u001f\\]/.test(path)) return '/dashboard';
  if (/^\/(login|register|api\/)/.test(path)) return '/dashboard';
  return path;
}

// ---------- Signed state cookie ----------
// The cookie binds the callback to the browser that started sign-in (login CSRF protection). It is HMAC-signed with a
// key derived from JWT_SECRET, expires after 10 minutes, and is cleared on the first callback, so it works once.
const STATE_KEY = () => crypto.createHash('sha256').update(`findwiseo:oauth-state:${env.auth.jwtSecret}`).digest();

export function signState(payload) {
  const body = b64url(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', STATE_KEY()).update(body).digest('base64url');
  return `${body}.${mac}`;
}

export function readState(cookieValue, now = Date.now()) {
  if (typeof cookieValue !== 'string' || cookieValue.length > 2000) return null;
  const [body, mac] = cookieValue.split('.');
  if (!body || !mac) return null;
  const expected = Buffer.from(crypto.createHmac('sha256', STATE_KEY()).update(body).digest('base64url'));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload.s !== 'string' || typeof payload.v !== 'string' || typeof payload.n !== 'string') return null;
  if (!Number.isFinite(payload.e) || payload.e * 1000 < now) return null;
  return payload;
}

export function stateCookieOptions() {
  return {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    // Lax, not Strict: Google returns the browser with a cross-site top-level GET, and browsers do not send Strict
    // cookies on that navigation. Lax cookies are sent on it, and only on safe (GET) top-level navigations.
    sameSite: 'lax',
    path: STATE_COOKIE_PATH,
    maxAge: STATE_TTL_SECONDS * 1000,
  };
}

// ---------- Authorization request ----------

export function startAuthorization({ returnTo }, now = Date.now()) {
  const state = randomToken();
  const verifier = randomToken(48); // 64 characters, within PKCE's 43-128
  const nonce = randomToken();
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const params = new URLSearchParams({
    client_id: env.google.clientId,
    redirect_uri: env.google.callbackUrl,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return {
    url: `${GOOGLE_AUTH_URL}?${params}`,
    cookie: signState({ s: state, v: verifier, n: nonce, r: safeReturnPath(returnTo), e: Math.floor(now / 1000) + STATE_TTL_SECONDS }),
  };
}

export function checkState(stored, returnedState) {
  if (!stored || typeof returnedState !== 'string') return false;
  const a = Buffer.from(stored.s);
  const b = Buffer.from(returnedState);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Token exchange ----------

export async function exchangeCode({ code, verifier }) {
  let response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        code,
        client_id: env.google.clientId,
        client_secret: env.google.clientSecret,
        redirect_uri: env.google.callbackUrl,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GoogleAuthError('google_failed', 'Google token endpoint could not be reached');
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok || !data || typeof data.id_token !== 'string') {
    // Only Google's short error code is kept (for example invalid_grant); never the request or response body.
    const reason = data && typeof data.error === 'string' ? data.error.slice(0, 40) : `HTTP ${response.status}`;
    throw new GoogleAuthError('google_failed', `Google token exchange failed: ${reason}`);
  }
  return data.id_token;
}

// ---------- ID token verification ----------

let jwksCache = { keys: new Map(), expiresAt: 0 };

async function googleKey(kid, now) {
  if (jwksCache.expiresAt > now && jwksCache.keys.has(kid)) return jwksCache.keys.get(kid);
  // Refetch when expired or when an unknown key id appears (Google rotates keys).
  let response;
  try {
    response = await fetchImpl(GOOGLE_JWKS_URL, { signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new GoogleAuthError('google_failed', 'Google signing keys could not be fetched');
  }
  if (!response.ok) throw new GoogleAuthError('google_failed', `Google signing keys: HTTP ${response.status}`);
  const body = await response.json();
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') || '')?.[1] || 3600);
  const keys = new Map();
  for (const jwk of Array.isArray(body?.keys) ? body.keys : []) {
    if (jwk.kty === 'RSA' && jwk.kid && jwk.n && jwk.e) keys.set(jwk.kid, crypto.createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' }));
  }
  jwksCache = { keys, expiresAt: now + Math.min(maxAge, 86_400) * 1000 };
  return keys.get(kid) || null;
}

// Verifies the ID token signature (RS256, Google's published keys) and the claims Google lists: iss, aud, exp; plus
// the nonce this browser was given. Returns the claims.
export async function verifyIdToken(idToken, { nonce }, now = Date.now()) {
  const parts = typeof idToken === 'string' ? idToken.split('.') : [];
  if (parts.length !== 3) throw new GoogleAuthError('google_failed', 'ID token is not a JWT');
  let header;
  let claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new GoogleAuthError('google_failed', 'ID token is malformed');
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new GoogleAuthError('google_failed', 'ID token algorithm is not RS256');
  const key = await googleKey(header.kid, now);
  if (!key) throw new GoogleAuthError('google_failed', 'ID token signed with an unknown key');
  const valid = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'));
  if (!valid) throw new GoogleAuthError('google_failed', 'ID token signature is invalid');

  const nowSeconds = Math.floor(now / 1000);
  if (!GOOGLE_ISSUERS.includes(claims.iss)) throw new GoogleAuthError('google_failed', 'ID token issuer is not Google');
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(env.google.clientId)) throw new GoogleAuthError('google_failed', 'ID token is for another client');
  if (!Number.isFinite(claims.exp) || claims.exp + CLOCK_SKEW_SECONDS < nowSeconds) throw new GoogleAuthError('google_failed', 'ID token has expired');
  if (Number.isFinite(claims.iat) && claims.iat - CLOCK_SKEW_SECONDS > nowSeconds) throw new GoogleAuthError('google_failed', 'ID token is issued in the future');
  const a = Buffer.from(String(claims.nonce || ''));
  const b = Buffer.from(String(nonce || ''));
  if (!nonce || a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new GoogleAuthError('google_failed', 'ID token nonce does not match');
  if (typeof claims.sub !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(claims.sub)) throw new GoogleAuthError('google_failed', 'ID token has no valid subject');
  return claims;
}
