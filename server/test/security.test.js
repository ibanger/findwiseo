import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csrfProtection, issueCsrfToken, CSRF_COOKIE } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { HttpError } from '../src/utils/httpError.js';

function fakeRes() {
  return {
    cookies: {},
    statusCode: 200,
    body: undefined,
    cookie(name, value) {
      this.cookies[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function fakeReq({ method = 'POST', cookie, header } = {}) {
  return {
    method,
    cookies: cookie ? { [CSRF_COOKIE]: cookie } : {},
    get: (name) => (name.toLowerCase() === 'x-csrf-token' ? header : undefined),
  };
}

const TOKEN = 'a'.repeat(64);

test('GET requests pass through the CSRF check without a token', () => {
  let passed = false;
  csrfProtection(fakeReq({ method: 'GET' }), fakeRes(), (err) => {
    passed = err === undefined;
  });
  assert.equal(passed, true);
});

test('a state-changing request without a token is rejected with 403', () => {
  let error;
  csrfProtection(fakeReq({ method: 'POST' }), fakeRes(), (err) => {
    error = err;
  });
  assert.ok(error instanceof HttpError);
  assert.equal(error.status, 403);
});

test('a token that does not match the cookie is rejected', () => {
  let error;
  csrfProtection(fakeReq({ cookie: TOKEN, header: 'b'.repeat(64) }), fakeRes(), (err) => {
    error = err;
  });
  assert.equal(error.status, 403);
});

test('a token of a different length is rejected without throwing', () => {
  let error;
  csrfProtection(fakeReq({ cookie: TOKEN, header: 'short' }), fakeRes(), (err) => {
    error = err;
  });
  assert.equal(error.status, 403);
});

test('a matching cookie and header pass', () => {
  let error = 'not-called';
  csrfProtection(fakeReq({ cookie: TOKEN, header: TOKEN }), fakeRes(), (err) => {
    error = err;
  });
  assert.equal(error, undefined);
});

test('issueCsrfToken creates a 64-character hex token and sets it as a readable cookie', () => {
  const res = fakeRes();
  const token = issueCsrfToken(fakeReq({ method: 'GET' }), res);
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(res.cookies[CSRF_COOKIE], token);
});

test('issueCsrfToken reuses a valid existing token instead of replacing it', () => {
  const res = fakeRes();
  const token = issueCsrfToken(fakeReq({ method: 'GET', cookie: TOKEN }), res);
  assert.equal(token, TOKEN);
});

test('issueCsrfToken ignores a malformed existing cookie', () => {
  const token = issueCsrfToken(fakeReq({ method: 'GET', cookie: 'not-a-token' }), fakeRes());
  assert.match(token, /^[a-f0-9]{64}$/);
});

test('error handler returns the status and message of a known HTTP error', () => {
  const res = fakeRes();
  errorHandler(new HttpError(409, 'Already exists', [{ path: 'email' }]), { method: 'POST', originalUrl: '/x' }, res, () => {});
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { error: { message: 'Already exists', details: [{ path: 'email' }] } });
});

test('error handler returns a 500 for unknown errors and never includes a stack trace (development mode)', () => {
  // The production branch that hides the message is NOT exercised here, because NODE_ENV is read at import time.
  // Verify it manually with NODE_ENV=production (see docs/VERIFICATION.md).
  const res = fakeRes();
  const originalError = console.error;
  console.error = () => {};
  try {
    errorHandler(new Error('SELECT * FROM users WHERE password = ...'), { method: 'GET', originalUrl: '/api/x' }, res, () => {});
  } finally {
    console.error = originalError;
  }
  assert.equal(res.statusCode, 500);
  assert.ok(res.body.error.message.length > 0);
  assert.ok(!JSON.stringify(res.body).includes('stack'));
});
