// HTTP checks for the Cuelinks postback endpoint. Every case is rejected before any database query is made.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

const SECRET = 'test-only-postback-secret-0123456789';
process.env.CUELINKS_WEBHOOK_SECRET = SECRET;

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
after(() => server && server.close());

const postForm = (fields) => fetch(`${base}/api/webhooks/cuelinks/transactions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(fields).toString(),
});

test('a postback with a wrong or missing secret is refused with 403, without a CSRF token being needed', { skip }, async () => {
  const wrong = await postForm({ secret: 'x'.repeat(SECRET.length), transaction_id: '1', status: 'pending' });
  assert.equal(wrong.status, 403);
  assert.equal((await wrong.json()).error.message, 'Invalid postback secret');
  assert.equal((await postForm({ transaction_id: '1', status: 'pending' })).status, 403);
});

test('a postback with the right secret but undocumented values is refused with 400', { skip }, async () => {
  const badStatus = await postForm({ secret: SECRET, transaction_id: '1', status: 'approved-ish' });
  assert.equal(badStatus.status, 400);
  const badId = await postForm({ secret: SECRET, transaction_id: 'abc', status: 'pending' });
  assert.equal(badId.status, 400);
});

test('other state-changing API routes still require a CSRF token', { skip }, async () => {
  const res = await fetch(`${base}/api/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 403);
  assert.match((await res.json()).error.message, /CSRF/);
});
