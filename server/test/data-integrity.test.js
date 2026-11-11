// Guards against fabricated catalogue data entering the project. No third-party packages needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csvToRecords } from '../src/importers/csv.js';
import { findTestFixtureRows, TEST_FIXTURE_PREFIX } from '../src/importers/catalogueRules.js';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(serverRoot, ...p), 'utf8');

test('no migration inserts, replaces or bulk-loads rows (no seeded catalogue data)', () => {
  const dir = path.join(serverRoot, 'migrations');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql'))) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.doesNotMatch(sql, /^\s*(INSERT|REPLACE|LOAD\s+DATA)\b/im, `${file} must not insert rows`);
  }
});

test('the shipped import template contains only a header row', () => {
  const lines = read('import-templates', 'catalogue-template.csv').split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^product_slug,/);
});

test('every test fixture uses the test-only prefix and the reserved .invalid domain', () => {
  const dir = path.join(serverRoot, 'test-fixtures');
  const csvFiles = fs.readdirSync(dir).filter((f) => f.endsWith('.csv'));
  assert.ok(csvFiles.length >= 2);
  for (const file of csvFiles) {
    const { records } = csvToRecords(fs.readFileSync(path.join(dir, file), 'utf8'));
    assert.ok(records.length > 0, `${file} has rows`);
    for (const { values: v } of records) {
      assert.ok(v.product_slug.startsWith(TEST_FIXTURE_PREFIX), `${file} product_slug must be test-only`);
      assert.ok(v.retailer_slug.startsWith(TEST_FIXTURE_PREFIX), `${file} retailer_slug must be test-only`);
      assert.match(new URL(v.retailer_website_url).hostname, /\.invalid$/, `${file} must use .invalid`);
      assert.match(new URL(v.product_url).hostname, /\.invalid$/, `${file} must use .invalid`);
      assert.match(v.product_name, /^TEST ONLY/, `${file} names must say TEST ONLY`);
    }
  }
});

test('fixture detection flags only test-only rows', () => {
  const real = { productSlug: 'apple-iphone-15', retailerSlug: 'real-shop' };
  const fake = { productSlug: 'test-only-phone-a', retailerSlug: 'real-shop' };
  assert.deepEqual(findTestFixtureRows([real, fake]), [fake]);
});

test('the test-fixtures README warns that the rows must never reach production', () => {
  assert.match(read('test-fixtures', 'README.md'), /never/i);
});
