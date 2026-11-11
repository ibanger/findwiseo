// HTTP-level checks for security behaviour. These need the full dependency set (npm install).
// They skip automatically when express or mysql2 are not installed. None of them need a running database:
// every case is rejected before any query is made.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

let createApp = null;
let loadProblem = null;
try {
  ({ createApp } = await import('../src/app.js'));
} catch (error) {
  loadProblem = error.message.split('\n')[0];
}
const skip = loadProblem ? `dependencies not installed (${loadProblem})` : false;

let server;
let base;

before(async () => {
  if (skip) return;
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  if (server) server.close();
});

test('unknown API routes return a JSON 404 without a stack trace', { skip }, async () => {
  const res = await fetch(`${base}/api/does-not-exist`);
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.error.message, 'Route not found');
  assert.equal(body.stack, undefined);
});

test('state-changing requests without a CSRF token are rejected with 403', { skip }, async () => {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'a@b.co', password: 'x' }),
  });
  assert.equal(res.status, 403);
});

test('the CSRF cookie is SameSite=Strict and the token is returned in the body', { skip }, async () => {
  const res = await fetch(`${base}/api/csrf`);
  assert.equal(res.status, 200);
  const { csrfToken } = await res.json();
  assert.match(csrfToken, /^[a-f0-9]{64}$/);
  const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('fw_csrf='));
  assert.ok(setCookie, 'csrf cookie is set');
  assert.match(setCookie, /SameSite=Strict/i);
});

test('a request with a matching CSRF token but an invalid body gets 400 with field details', { skip }, async () => {
  const tokenRes = await fetch(`${base}/api/csrf`);
  const { csrfToken } = await tokenRes.json();
  const cookie = tokenRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ email: 'not-an-email', password: '' }),
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.message, 'Validation failed');
  assert.ok(Array.isArray(body.error.details) && body.error.details.length > 0);
});

test('responses carry basic security headers from helmet', { skip }, async () => {
  const res = await fetch(`${base}/api/does-not-exist`);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('malformed JSON bodies get a 400, not a 500', { skip }, async () => {
  const tokenRes = await fetch(`${base}/api/csrf`);
  const { csrfToken } = await tokenRes.json();
  const cookie = tokenRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
    body: '{not json',
  });
  assert.equal(res.status, 400);
});
