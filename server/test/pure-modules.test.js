import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitSqlStatements } from '../src/utils/sql.js';
import { pickSearchTerm } from '../src/services/assistantTerms.js';
import { getOutboundUrl, registerAdapter } from '../src/services/retailerIntegrations/index.js';
import { HttpError, badRequest, notFound, conflict } from '../src/utils/httpError.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('the initial migration splits into one statement per table', () => {
  const sql = fs.readFileSync(path.resolve(here, '../migrations/001_init.sql'), 'utf8');
  const statements = splitSqlStatements(sql);
  const tables = statements.filter((s) => s.startsWith('CREATE TABLE'));
  assert.equal(statements.length, 12);
  assert.equal(tables.length, 12);
  assert.ok(tables[0].startsWith('CREATE TABLE users ('), 'the first table must not be lost to the header comments');
});

test('splitSqlStatements drops comment-only lines and trailing semicolons', () => {
  const statements = splitSqlStatements('-- header\nCREATE TABLE a (id INT);\n-- note\nCREATE TABLE b (id INT);\n');
  assert.deepEqual(statements, ['CREATE TABLE a (id INT)', 'CREATE TABLE b (id INT)']);
});

test('pickSearchTerm chooses the longest meaningful word', () => {
  assert.equal(pickSearchTerm('Which headphones should I buy under budget?'), 'headphones');
});

test('pickSearchTerm returns null when only stopwords remain', () => {
  assert.equal(pickSearchTerm('what should I buy?'), null);
  assert.equal(pickSearchTerm(''), null);
});

test('outbound URL is the plain retailer URL when no affiliate adapter is configured', async () => {
  const url = await getOutboundUrl({ retailerSlug: 'shop-one', productUrl: 'https://shop-one.example/p/1' });
  assert.equal(url, 'https://shop-one.example/p/1');
});

test('an unconfigured adapter is never asked to build a link', async () => {
  let called = false;
  registerAdapter('shop-two', {
    name: 'shop-two',
    isConfigured: () => false,
    buildAffiliateUrl: async () => {
      called = true;
      return 'https://affiliate.example/x';
    },
  });
  const url = await getOutboundUrl({ retailerSlug: 'shop-two', productUrl: 'https://shop-two.example/p' });
  assert.equal(url, 'https://shop-two.example/p');
  assert.equal(called, false);
});

test('a failing configured adapter falls back to the plain retailer URL', async () => {
  registerAdapter('shop-three', {
    name: 'shop-three',
    isConfigured: () => true,
    buildAffiliateUrl: async () => {
      throw new Error('upstream down');
    },
  });
  const url = await getOutboundUrl({ retailerSlug: 'shop-three', productUrl: 'https://shop-three.example/p' });
  assert.equal(url, 'https://shop-three.example/p');
});

test('the Cuelinks adapter is registered and reports unconfigured without credentials', async () => {
  const { default: cuelinks } = await import('../src/services/retailerIntegrations/cuelinks.js');
  assert.equal(cuelinks.name, 'cuelinks');
  assert.equal(cuelinks.isConfigured(), false);
  // Without CUELINKS_API_KEY the adapter refuses to run, so no Cuelinks call can be made.
  await assert.rejects(() => cuelinks.buildAffiliateUrl('https://shop-one.example/p/1'), /not configured/);
});

test('HTTP error helpers set the expected status codes', () => {
  assert.equal(badRequest('x').status, 400);
  assert.equal(notFound('x').status, 404);
  assert.equal(conflict('x').status, 409);
  const err = new HttpError(418, 'teapot');
  assert.ok(err instanceof Error);
  assert.equal(err.status, 418);
});
