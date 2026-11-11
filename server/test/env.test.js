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
  });
  assert.equal(r.code, 0, r.err);
});
