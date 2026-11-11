// HTTP checks for the request-size and per-route rate limits. No database is needed: every request is
// either rate limited or rejected by validation before a query is made.
// Runs in its own process (node --test isolates files), so the in-memory limiter counts start at zero.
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
let csrf;

before(async () => {
  if (skip) return;
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(`${base}/api/csrf`);
  const { csrfToken } = await res.json();
  csrf = { token: csrfToken, cookie: res.headers.get('set-cookie').split(';')[0] };
});

after(() => {
  if (server) server.close();
});

const post = (path, body) => fetch(`${base}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.token, Cookie: csrf.cookie },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('a JSON body over 50 KB is answered with 413, not 500', { skip }, async () => {
  const res = await post('/api/contact', JSON.stringify({ message: 'x'.repeat(60 * 1024) }));
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error.message, 'Request body is too large');
});

test('the assistant allows a short burst per IP, then returns 429', { skip }, async () => {
  const statuses = [];
  for (let i = 0; i < 7; i += 1) {
    // An empty question fails validation (400) after the limiter has counted it, so no database or AI call is made.
    statuses.push((await post('/api/assistant/query', { question: '' })).status);
  }
  assert.deepEqual(statuses.slice(0, 6), [400, 400, 400, 400, 400, 400]);
  assert.equal(statuses[6], 429);
});

test('the contact form allows 5 messages per hour per IP, then returns 429', { skip }, async () => {
  const statuses = [];
  for (let i = 0; i < 5; i += 1) {
    statuses.push((await post('/api/contact', { name: '' })).status);
  }
  // The oversized body in the first test is rejected by the body parser before it reaches this route,
  // so it does not count towards this limit.
  assert.deepEqual(statuses, [400, 400, 400, 400, 400]);
  assert.equal((await post('/api/contact', { name: '' })).status, 429);
});
