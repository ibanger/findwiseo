// Runs config/env.js in child processes so each case gets a clean environment.
// These need no third-party packages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const envModule = path.resolve(here, '../src/config/env.js');

// Clean environment: no inherited .env values leak into the test.
function loadWith(vars) {
  const base = { PATH: process.env.PATH, HOME: process.env.HOME };
  const script = `import(${JSON.stringify(envModule)}).then(() => console.log('OK')).catch((e) => { console.error(e.message); process.exit(3); });`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...base, ...vars },
    encoding: 'utf8',
    cwd: path.resolve(here, '..'),
  });
  return { code: result.status, out: result.stdout.trim(), err: result.stderr.trim() };
}

const STRONG_SECRET = 'a'.repeat(40);

test('development mode starts with defaults', () => {
  const r = loadWith({ NODE_ENV: 'development' });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, 'OK');
});

test('production refuses to start with the development JWT default (no JWT_SECRET set)', () => {
  const r = loadWith({
    NODE_ENV: 'production',
    DB_PASSWORD: 'x',
    CLIENT_ORIGIN: 'https://example.invalid',
  });
  // Without JWT_SECRET, the required() check fires first in production.
  assert.equal(r.code, 3);
  assert.match(r.err, /JWT_SECRET/);
});

test('production refuses a JWT secret shorter than 32 characters', () => {
  const r = loadWith({
    NODE_ENV: 'production',
    JWT_SECRET: 'short',
    DB_PASSWORD: 'x',
    CLIENT_ORIGIN: 'https://example.invalid',
  });
  assert.equal(r.code, 3);
  assert.match(r.err, /at least 32/);
});

test('production refuses a missing database password', () => {
  const r = loadWith({
    NODE_ENV: 'production',
    JWT_SECRET: STRONG_SECRET,
    CLIENT_ORIGIN: 'https://example.invalid',
  });
  assert.equal(r.code, 3);
  assert.match(r.err, /DB_PASSWORD/);
});

test('production refuses a non-https client origin', () => {
  const r = loadWith({
    NODE_ENV: 'production',
    JWT_SECRET: STRONG_SECRET,
    DB_PASSWORD: 'x',
    CLIENT_ORIGIN: 'http://example.invalid',
  });
  assert.equal(r.code, 3);
  assert.match(r.err, /https/);
});

test('production starts when every requirement is met', () => {
  const r = loadWith({
    NODE_ENV: 'production',
    JWT_SECRET: STRONG_SECRET,
    DB_PASSWORD: 'x',
    CLIENT_ORIGIN: 'https://example.invalid',
    APP_URL: 'https://example.invalid',
    MAIL_TRANSPORT: 'disabled',
  });
  assert.equal(r.code, 0, r.err);
});

test('an unparseable JWT_EXPIRES_IN is refused, so token and cookie lifetimes cannot drift', () => {
  for (const value of ['2 hours', '1.5h', '10', '0h']) {
    const r = loadWith({ NODE_ENV: 'development', JWT_EXPIRES_IN: value });
    assert.equal(r.code, 3, `expected refusal for ${value}`);
    assert.match(r.err, /JWT_EXPIRES_IN/);
  }
});

test('an unsupported DEFAULT_CURRENCY or malformed DEFAULT_COUNTRY is refused', () => {
  const currency = loadWith({ NODE_ENV: 'development', DEFAULT_CURRENCY: 'XYZ' });
  assert.equal(currency.code, 3);
  assert.match(currency.err, /DEFAULT_CURRENCY/);
  const country = loadWith({ NODE_ENV: 'development', DEFAULT_COUNTRY: 'IND' });
  assert.equal(country.code, 3);
  assert.match(country.err, /DEFAULT_COUNTRY/);
});

test('production refuses a missing https APP_URL, the console mail transport, and SMTP without host or sender', () => {
  const base = { NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET, DB_PASSWORD: 'x', CLIENT_ORIGIN: 'https://example.invalid' };
  assert.match(loadWith({ ...base, MAIL_TRANSPORT: 'disabled' }).err, /APP_URL/);
  assert.match(loadWith({ ...base, APP_URL: 'https://example.invalid', MAIL_TRANSPORT: 'log' }).err, /development only/);
  assert.match(loadWith({ ...base, APP_URL: 'https://example.invalid' }).err, /SMTP_HOST and MAIL_FROM/, 'smtp is the production default');
  assert.equal(loadWith({ ...base, APP_URL: 'https://example.invalid', SMTP_HOST: 'smtp.example.invalid', MAIL_FROM: 'x@example.invalid' }).code, 0);
});
