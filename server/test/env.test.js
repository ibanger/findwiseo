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
  // FINDWISEO_IGNORE_ENV_FILE keeps the developer's server/.env out of these checks.
  const base = { PATH: process.env.PATH, HOME: process.env.HOME, FINDWISEO_IGNORE_ENV_FILE: '1' };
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

test('Google Sign-In settings: id and secret together, a real client id format, and the exact callback path', () => {
  const dev = { NODE_ENV: 'development' };
  assert.match(loadWith({ ...dev, GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com' }).err, /must be set together/);
  assert.match(loadWith({ ...dev, GOOGLE_CLIENT_ID: 'not-a-client-id', GOOGLE_CLIENT_SECRET: 's' }).err, /apps\.googleusercontent\.com/);
  assert.match(loadWith({ ...dev, GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 's', GOOGLE_CALLBACK_URL: 'http://localhost:5173/oauth/cb' }).err, /\/api\/auth\/google\/callback/);
  assert.equal(loadWith({ ...dev, GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 's' }).code, 0, 'callback defaults to APP_URL + /api/auth/google/callback');
});

test('production requires the Google callback to be https and on the site origin', () => {
  const prod = { NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET, DB_PASSWORD: 'x', CLIENT_ORIGIN: 'https://example.invalid', APP_URL: 'https://example.invalid', MAIL_TRANSPORT: 'disabled', GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 's' };
  assert.equal(loadWith(prod).code, 0);
  assert.match(loadWith({ ...prod, GOOGLE_CALLBACK_URL: 'http://example.invalid/api/auth/google/callback' }).err, /must be https/);
  assert.match(loadWith({ ...prod, GOOGLE_CALLBACK_URL: 'https://api.other.invalid/api/auth/google/callback' }).err, /APP_URL origin/);
});

test('SMTP port and TLS mode must agree, and Resend needs the username "resend"', () => {
  const dev = { NODE_ENV: 'development', MAIL_TRANSPORT: 'smtp' };
  assert.match(loadWith({ ...dev, SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_SECURE: 'false', SMTP_USER: 'resend' }).err, /465 needs SMTP_SECURE=true/);
  assert.match(loadWith({ ...dev, SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '587', SMTP_SECURE: 'true', SMTP_USER: 'resend' }).err, /587 needs SMTP_SECURE=false/);
  assert.match(loadWith({ ...dev, SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'me@example.com' }).err, /must be the word "resend"/);
  assert.equal(loadWith({ ...dev, SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'resend' }).code, 0);
  assert.equal(loadWith({ ...dev, SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_USER: 'resend' }).code, 0);
});

test('MAIL_FROM must contain an email address', () => {
  const dev = { NODE_ENV: 'development' };
  assert.match(loadWith({ ...dev, MAIL_FROM: 'findwiseo' }).err, /MAIL_FROM/);
  assert.equal(loadWith({ ...dev, MAIL_FROM: 'findwiseo <alerts@findwiseo.example>' }).code, 0);
  assert.equal(loadWith({ ...dev, MAIL_FROM: 'alerts@findwiseo.example' }).code, 0);
});
