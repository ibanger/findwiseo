// Phase 1 foundation fixes: pure checks that need no database and no running server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { escapeLike } from '../src/utils/sql.js';
import { parseDurationSeconds, env } from '../src/config/env.js';
import { signSession, sessionCookieOptions } from '../src/middleware/auth.js';
import { csrfProtection, CSRF_COOKIE } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { compareSchema, productSearchSchema } from '../src/validation/schemas.js';
import { SUPPORTED_CURRENCIES } from '../src/config/currencies.js';
import { ALLOWED_CURRENCIES } from '../src/importers/catalogueRules.js';
import { hashIp } from '../src/services/clickService.js';

function fakeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test('escapeLike makes % _ and \\ literal', () => {
  assert.equal(escapeLike('50% off_now'), '50\\% off\\_now');
  assert.equal(escapeLike('a\\b'), 'a\\\\b');
  assert.equal(escapeLike('headphones'), 'headphones');
});

test('parseDurationSeconds accepts s, m, h and d and rejects anything else', () => {
  assert.equal(parseDurationSeconds('45s'), 45);
  assert.equal(parseDurationSeconds('30m'), 1800);
  assert.equal(parseDurationSeconds('2h'), 7200);
  assert.equal(parseDurationSeconds('7d'), 604800);
  for (const bad of ['', '2', '2 h', '1.5h', '-1h', '0m', '2w', 'abc']) {
    assert.equal(parseDurationSeconds(bad), null, `"${bad}" must be rejected`);
  }
});

test('the session cookie lives exactly as long as the JWT it carries', () => {
  const token = signSession({ id: 1, email: 'person@example.com' });
  const { iat, exp } = jwt.decode(token);
  assert.equal(exp - iat, env.auth.sessionTtlSeconds);
  assert.equal(sessionCookieOptions().maxAge, env.auth.sessionTtlSeconds * 1000);
});

test('a CSRF header with the same character count but more bytes is rejected with 403, not a crash', () => {
  const cookie = 'a'.repeat(64);
  const header = `é${'a'.repeat(63)}`; // 64 characters, 65 bytes
  assert.equal(header.length, cookie.length);
  let error;
  assert.doesNotThrow(() => {
    csrfProtection(
      { method: 'POST', cookies: { [CSRF_COOKIE]: cookie }, get: () => header },
      fakeRes(),
      (err) => { error = err; },
    );
  });
  assert.equal(error.status, 403);
});

test('an oversized request body returns 413, and other body-parser client errors keep their 4xx status', () => {
  const tooLarge = fakeRes();
  errorHandler(Object.assign(new Error('request entity too large'), { type: 'entity.too.large', status: 413, expose: true }), {}, tooLarge, () => {});
  assert.equal(tooLarge.statusCode, 413);

  const badCharset = fakeRes();
  errorHandler(Object.assign(new Error('unsupported charset "X"'), { type: 'charset.unsupported', status: 415, expose: true }), {}, badCharset, () => {});
  assert.equal(badCharset.statusCode, 415);
  assert.ok(!badCharset.body.error.message.includes('charset "X"'), 'parser details are not echoed back');
});

test('compare ids are length-capped before being split', () => {
  assert.deepEqual(compareSchema.parse({ ids: '1,2,3' }).ids, [1, 2, 3]);
  const huge = Array.from({ length: 5000 }, (_, i) => i + 1).join(',');
  assert.equal(compareSchema.safeParse({ ids: huge }).success, false);
});

test('search accepts a supported listing currency and rejects others', () => {
  assert.equal(productSearchSchema.parse({ currency: 'usd' }).currency, 'USD');
  assert.equal(productSearchSchema.parse({}).currency, undefined, 'omitted: the service applies the market currency');
  assert.equal(productSearchSchema.safeParse({ currency: 'XYZ' }).success, false);
});

test('one currency list is shared by config, validation and the importer', () => {
  assert.equal(ALLOWED_CURRENCIES, SUPPORTED_CURRENCIES);
  assert.equal(SUPPORTED_CURRENCIES[0], 'INR');
});

test('the market defaults to India and INR', () => {
  // The test process has no DEFAULT_CURRENCY or DEFAULT_COUNTRY set unless the developer exported them.
  if (!process.env.DEFAULT_CURRENCY) assert.equal(env.market.currency, 'INR');
  if (!process.env.DEFAULT_COUNTRY) assert.equal(env.market.country, 'IN');
});

test('click IP hashes are keyed: they differ from a plain SHA-256 and are stable per address', () => {
  const ip = '203.0.113.7';
  const hashed = hashIp(ip);
  assert.match(hashed, /^[a-f0-9]{64}$/);
  assert.equal(hashIp(ip), hashed);
  assert.notEqual(hashed, crypto.createHash('sha256').update(ip).digest('hex'));
  assert.notEqual(hashIp('203.0.113.8'), hashed);
  assert.equal(hashIp(undefined), null);
});
