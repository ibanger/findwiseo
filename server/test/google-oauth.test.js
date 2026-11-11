// Google Sign-In: state, PKCE, authorization URL, token exchange, ID token verification, and the HTTP routes.
// No network and no real credentials: Google's token and key endpoints are replaced by a local test double, and
// ID tokens are signed with an RSA key generated here. Every value is TEST-ONLY.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';

process.env.GOOGLE_CLIENT_ID = 'test-only-client.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-only-client-secret-not-real';
process.env.APP_URL = 'http://localhost:5173';

const google = await import('../src/services/oauth/google.js');
const { createApp } = await import('../src/app.js');

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid-1', alg: 'RS256', use: 'sig' };

export function signIdToken(claims, { key = privateKey, kid = 'test-kid-1', alg = 'RS256' } = {}) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const input = `${enc({ alg, kid, typ: 'JWT' })}.${enc(claims)}`;
  const sig = alg === 'RS256' ? crypto.sign('RSA-SHA256', Buffer.from(input), key).toString('base64url') : '';
  return `${input}.${sig}`;
}
const now = () => Math.floor(Date.now() / 1000);
const baseClaims = (overrides = {}) => ({
  iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1234567890', email: 'person@example.com', email_verified: true,
  iat: now(), exp: now() + 3600, nonce: 'n-1', ...overrides,
});

// Test double for Google's endpoints.
const calls = [];
let tokenReply = { status: 200, body: {} };
google.setGoogleFetchForTests(async (url, init = {}) => {
  calls.push({ url: String(url), init });
  if (String(url) === google.GOOGLE_JWKS_URL) {
    return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { 'Cache-Control': 'public, max-age=600' } });
  }
  if (String(url) === google.GOOGLE_TOKEN_URL) return new Response(JSON.stringify(tokenReply.body), { status: tokenReply.status });
  return new Response('not found', { status: 404 });
});

let server;
let base;
before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const cookieFrom = (res, name) => (res.headers.getSetCookie?.() || []).find((c) => c.startsWith(`${name}=`));

test('only paths on this site are accepted as the place to return to after sign-in', () => {
  assert.equal(google.safeReturnPath('/product/kettle?x=1'), '/product/kettle?x=1');
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/login', '/api/auth/me', '', undefined, `/${'a'.repeat(400)}`]) {
    assert.equal(google.safeReturnPath(bad), '/dashboard', String(bad));
  }
});

test('the state cookie is signed, expires, and rejects any change', () => {
  const value = google.signState({ s: 'state', v: 'verifier', n: 'nonce', r: '/x', e: now() + 60 });
  assert.equal(google.readState(value).s, 'state');
  const [body, mac] = value.split('.');
  const forged = Buffer.from(JSON.stringify({ s: 'attacker', v: 'v', n: 'n', r: '/', e: now() + 60 })).toString('base64url');
  assert.equal(google.readState(`${forged}.${mac}`), null, 'a changed payload fails the signature');
  assert.equal(google.readState(`${body}.x${mac.slice(1)}`), null);
  assert.equal(google.readState(google.signState({ s: 's', v: 'v', n: 'n', r: '/', e: now() - 1 })), null, 'expired');
  assert.equal(google.readState(undefined), null);
});

test('the authorization URL uses the documented endpoint, PKCE S256, state, nonce and the exact callback', () => {
  const { url, cookie } = google.startAuthorization({ returnTo: '/deals' });
  const u = new URL(url);
  assert.equal(`${u.origin}${u.pathname}`, 'https://accounts.google.com/o/oauth2/v2/auth');
  const p = u.searchParams;
  const stored = google.readState(cookie);
  assert.equal(p.get('client_id'), CLIENT_ID);
  assert.equal(p.get('redirect_uri'), 'http://localhost:5173/api/auth/google/callback');
  assert.equal(p.get('response_type'), 'code');
  assert.equal(p.get('scope'), 'openid email profile');
  assert.equal(p.get('state'), stored.s);
  assert.equal(p.get('nonce'), stored.n);
  assert.equal(p.get('code_challenge_method'), 'S256');
  assert.equal(p.get('code_challenge'), crypto.createHash('sha256').update(stored.v).digest('base64url'));
  assert.equal(stored.r, '/deals');
  assert.ok(!url.includes('test-only-client-secret'), 'the client secret never goes to the browser');
});

test('the code exchange sends the secret only in the POST body, and reports Google errors without details', async () => {
  tokenReply = { status: 200, body: { id_token: 'x.y.z', access_token: 'test-only-access' } };
  calls.length = 0;
  assert.equal(await google.exchangeCode({ code: 'test-only-code-123', verifier: 'v'.repeat(64) }), 'x.y.z');
  const call = calls.find((c) => c.url === google.GOOGLE_TOKEN_URL);
  assert.equal(call.init.method, 'POST');
  const form = new URLSearchParams(call.init.body);
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('code_verifier'), 'v'.repeat(64));
  assert.equal(form.get('client_secret'), 'test-only-client-secret-not-real');
  assert.equal(form.get('redirect_uri'), 'http://localhost:5173/api/auth/google/callback');

  tokenReply = { status: 400, body: { error: 'invalid_grant', error_description: 'Bad Request' } };
  await assert.rejects(google.exchangeCode({ code: 'test-only-code-123', verifier: 'v'.repeat(64) }), (e) => e.code === 'google_failed'
    && /invalid_grant/.test(e.message) && !e.message.includes('test-only-client-secret') && !e.message.includes('test-only-code'));
});

test('a valid Google ID token passes; wrong issuer, audience, expiry, nonce, signature or algorithm fail', async () => {
  const ok = await google.verifyIdToken(signIdToken(baseClaims()), { nonce: 'n-1' });
  assert.equal(ok.sub, '1234567890');
  assert.equal((await google.verifyIdToken(signIdToken(baseClaims({ iss: 'accounts.google.com' })), { nonce: 'n-1' })).iss, 'accounts.google.com');

  const bad = [
    [signIdToken(baseClaims({ iss: 'https://evil.example' })), /issuer/],
    [signIdToken(baseClaims({ aud: 'someone-else.apps.googleusercontent.com' })), /another client/],
    [signIdToken(baseClaims({ exp: now() - 3600 })), /expired/],
    [signIdToken(baseClaims({ nonce: 'other' })), /nonce/],
    [signIdToken(baseClaims(), { key: other.privateKey }), /signature/],
    [signIdToken(baseClaims(), { alg: 'none' }), /RS256/],
    [signIdToken(baseClaims(), { kid: 'unknown-kid' }), /unknown key/],
    [signIdToken(baseClaims({ sub: '' })), /subject/],
    ['not-a-jwt', /not a JWT/],
  ];
  for (const [token, message] of bad) {
    await assert.rejects(google.verifyIdToken(token, { nonce: 'n-1' }), (e) => e.code === 'google_failed' && message.test(e.message), String(message));
  }
});

test('GET /api/auth/providers reports Google as available', async () => {
  assert.deepEqual(await (await fetch(`${base}/api/auth/providers`)).json(), { google: true });
});

test('GET /api/auth/google redirects to Google and sets an HttpOnly, SameSite=Lax state cookie scoped to the callback', async () => {
  const res = await fetch(`${base}/api/auth/google?returnTo=//evil.example`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.ok(res.headers.get('location').startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
  const cookie = cookieFrom(res, 'fw_oauth_google');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\/api\/auth\/google/);
  assert.match(cookie, /Max-Age=600/);
  const stored = google.readState(decodeURIComponent(cookie.split(';')[0].split('=').slice(1).join('=')));
  assert.equal(stored.r, '/dashboard', 'an off-site return address is replaced');
});

test('a callback without the state cookie is refused (login CSRF), and no session is created', async () => {
  const res = await fetch(`${base}/api/auth/google/callback?code=test-only-code-123&state=whatever`, { redirect: 'manual' });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/login?error=google_state');
  assert.equal(cookieFrom(res, 'fw_session'), undefined);
});

test('a callback whose state does not match the cookie is refused, and the cookie is cleared', async () => {
  const start = await fetch(`${base}/api/auth/google`, { redirect: 'manual' });
  const cookie = cookieFrom(start, 'fw_oauth_google').split(';')[0];
  const res = await fetch(`${base}/api/auth/google/callback?code=test-only-code-123&state=attacker-state`, { redirect: 'manual', headers: { Cookie: cookie } });
  assert.equal(res.headers.get('location'), '/login?error=google_state');
  assert.match(cookieFrom(res, 'fw_oauth_google'), /Expires=Thu, 01 Jan 1970/);
  assert.equal(cookieFrom(res, 'fw_session'), undefined);
});

test('cancelling on Google returns a friendly error code', async () => {
  const start = await fetch(`${base}/api/auth/google`, { redirect: 'manual' });
  const cookie = cookieFrom(start, 'fw_oauth_google').split(';')[0];
  const res = await fetch(`${base}/api/auth/google/callback?error=access_denied`, { redirect: 'manual', headers: { Cookie: cookie } });
  assert.equal(res.headers.get('location'), '/login?error=google_cancelled');
});

test('the callback cannot be POSTed: state-changing requests still need the CSRF token', async () => {
  const res = await fetch(`${base}/api/auth/google/callback`, { method: 'POST' });
  assert.equal(res.status, 403);
});
