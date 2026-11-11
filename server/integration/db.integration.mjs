// MySQL integration suite. Runs against a real MySQL 8 server.
//
// SAFETY: drops and recreates every table in the database named by DB_NAME.
// It refuses to run unless FINDWISEO_TEST_DB=1 AND DB_NAME ends in "_test".
// Test data is limited to rows with the "test-only-" prefix and the reserved .invalid domain.
//
// Run with:  npm run test:db
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..');
const fixtures = path.join(serverRoot, 'test-fixtures');

// Read the environment before any module loads it. Keep the opt-in local to this suite.
const { env } = await import('../src/config/env.js');
const allowed = process.env.FINDWISEO_TEST_DB === '1' && /_test$/.test(env.db.database) && !env.isProduction;
const skip = allowed ? false : 'set FINDWISEO_TEST_DB=1, DB_NAME ending in _test, and NODE_ENV not production';

const { pool, query, withTransaction } = await import('../src/db/pool.js');
const { runMigrations, getMigrationStatus } = await import('../src/db/migrate.js');
const { csvToRecords } = await import('../src/importers/csv.js');
const { validateCatalogueRecords } = await import('../src/importers/catalogueRules.js');
const { writeCatalogueRows } = await import('../src/importers/catalogueImport.js');
const productService = await import('../src/services/productService.js');
const authService = await import('../src/services/authService.js');
const clickService = await import('../src/services/clickService.js');

const readFixture = (name) => {
  const { rows, errors } = validateCatalogueRecords(csvToRecords(fs.readFileSync(path.join(fixtures, name), 'utf8')));
  assert.deepEqual(errors, [], `fixture ${name} must validate`);
  return rows;
};

async function dropAllTables() {
  const connection = await pool.getConnection();
  try {
    const [tables] = await connection.query(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()",
    );
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of tables) await connection.query(`DROP TABLE \`${t.name}\``);
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    connection.release();
  }
}

async function cleanupTestRows() {
  await query("DELETE FROM products WHERE slug LIKE 'test-only-%'");
  await query("DELETE FROM retailers WHERE slug LIKE 'test-only-%'");
  await query("DELETE FROM categories WHERE slug LIKE 'test-only-%'");
  await query("DELETE FROM users WHERE email LIKE '%@integration-test.invalid'");
}

before(async () => {
  if (skip) return;
  await dropAllTables();
});

after(async () => {
  if (!skip) {
    await cleanupTestRows();
  }
  await pool.end();
});

test('migration applies 001 once, creates 12 tables, and a second run has nothing to do', { skip }, async () => {
  const logged = [];
  await runMigrations({ log: (m) => logged.push(m) });
  assert.ok(logged.some((m) => m.includes('applied  001_init.sql')));

  const tables = (await query(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> 'schema_migrations'",
  )).map((r) => r.name).sort();
  assert.deepEqual(tables, [
    'affiliate_clicks', 'categories', 'coupons', 'notification_outbox', 'price_alerts', 'price_history',
    'product_offers', 'products', 'retailers', 'user_preferences', 'users', 'wishlist_items',
  ]);

  const second = [];
  await runMigrations({ log: (m) => second.push(m) });
  assert.deepEqual(second, ['No pending migrations.']);
});

test('migrate:status is read-only: it reports pending files without creating anything', { skip }, async () => {
  await dropAllTables();
  const connection = await pool.getConnection();
  try {
    const status = await getMigrationStatus(connection, { create: false });
    assert.deepEqual(status.applied, []);
    assert.deepEqual(status.pending, ['001_init.sql']);
    const [[found]] = await connection.query(
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'schema_migrations'",
    );
    assert.equal(Number(found.n), 0, 'status must not create schema_migrations');
  } finally {
    connection.release();
  }
  await runMigrations({ log: () => {} });
});

test('schema has the required column definitions', { skip }, async () => {
  const cols = await query(
    `SELECT column_name AS name, is_nullable AS nullable, column_default AS dflt, column_type AS type
     FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'product_offers'`,
  );
  const byName = Object.fromEntries(cols.map((c) => [c.name, c]));
  assert.equal(byName.in_stock.nullable, 'NO');
  assert.equal(byName.in_stock.dflt, null, 'in_stock must not have a default');
  assert.equal(byName.price_cents.type, 'int unsigned');
  assert.equal(byName.currency.dflt, 'INR');
  assert.ok(byName.source_ref, 'source_ref must exist');
});

test('foreign-key column types match the referenced primary keys', { skip }, async () => {
  const mismatches = await query(
    `SELECT kcu.table_name AS child, kcu.column_name AS col, c.column_type AS child_type, p.column_type AS parent_type
     FROM information_schema.key_column_usage kcu
     JOIN information_schema.columns c ON c.table_schema = kcu.table_schema AND c.table_name = kcu.table_name AND c.column_name = kcu.column_name
     JOIN information_schema.columns p ON p.table_schema = kcu.referenced_table_schema AND p.table_name = kcu.referenced_table_name AND p.column_name = kcu.referenced_column_name
     WHERE kcu.table_schema = DATABASE() AND kcu.referenced_table_name IS NOT NULL AND c.column_type <> p.column_type`,
  );
  assert.deepEqual(mismatches, []);
});

test('the catalogue import writes fixture rows with prices in minor units and records price history', { skip }, async () => {
  const rows = readFixture('TEST-ONLY-catalogue.csv');
  const counts = await writeCatalogueRows(rows, { sourceFile: 'TEST-ONLY-catalogue.csv' });
  assert.deepEqual(counts, {
    categoriesCreated: 1,
    retailersCreated: 2,
    productsCreated: 2,
    productsUpdated: 0,
    offersCreated: 3,
    offersUpdated: 0,
    priceHistoryRows: 3,
  });

  const offers = await query(
    `SELECT p.slug, r.slug AS retailer, o.price_cents, o.currency, o.in_stock, o.source_ref
     FROM product_offers o JOIN products p ON p.id = o.product_id JOIN retailers r ON r.id = o.retailer_id
     WHERE p.slug LIKE 'test-only-%' ORDER BY p.slug, r.slug`,
  );
  assert.equal(offers.length, 3);
  const shopOne = offers.find((o) => o.slug === 'test-only-phone-a' && o.retailer === 'test-only-shop-one');
  assert.equal(Number(shopOne.price_cents), 100000, '1000.00 INR is stored as 100000 paise');
  assert.equal(shopOne.currency, 'INR');
  assert.equal(shopOne.source_ref, 'TEST-ONLY-catalogue.csv:2');
  const shopTwo = offers.find((o) => o.retailer === 'test-only-shop-two');
  assert.equal(Number(shopTwo.price_cents), 109950);
  assert.equal(Number(shopTwo.in_stock), 0);
});

test('re-importing the same file changes nothing and adds no price history', { skip }, async () => {
  const rows = readFixture('TEST-ONLY-catalogue.csv');
  const counts = await writeCatalogueRows(rows, { sourceFile: 'TEST-ONLY-catalogue.csv' });
  assert.equal(counts.productsCreated, 0);
  assert.equal(counts.offersCreated, 0);
  assert.equal(counts.offersUpdated, 3);
  assert.equal(counts.priceHistoryRows, 0);
  const [{ n }] = await query(
    "SELECT COUNT(*) AS n FROM price_history h JOIN product_offers o ON o.id = h.offer_id JOIN products p ON p.id = o.product_id WHERE p.slug LIKE 'test-only-%'",
  );
  assert.equal(Number(n), 3);
});

test('a changed price adds exactly one price-history row', { skip }, async () => {
  const rows = readFixture('TEST-ONLY-catalogue-changed-price.csv');
  const counts = await writeCatalogueRows(rows, { sourceFile: 'TEST-ONLY-catalogue-changed-price.csv' });
  assert.equal(counts.priceHistoryRows, 1);
  const [{ n }] = await query(
    `SELECT COUNT(*) AS n FROM price_history h JOIN product_offers o ON o.id = h.offer_id
     JOIN products p ON p.id = o.product_id JOIN retailers r ON r.id = o.retailer_id
     WHERE p.slug = 'test-only-phone-a' AND r.slug = 'test-only-shop-one'`,
  );
  assert.equal(Number(n), 2);
});

test('a failure part-way through an import rolls back every row in that import', { skip }, async () => {
  const good = readFixture('TEST-ONLY-catalogue.csv')[0];
  const probe = { ...good, productSlug: 'test-only-rollback-probe', retailerSlug: 'test-only-shop-one' };
  // Negative price violates INT UNSIGNED in strict mode, so the offer insert fails after the product row is written.
  const poisoned = { ...probe, priceCents: -1 };
  await assert.rejects(() => writeCatalogueRows([probe, poisoned], { sourceFile: 'rollback-probe' }));
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM products WHERE slug = 'test-only-rollback-probe'");
  assert.equal(Number(n), 0, 'the product written before the failure must be rolled back');
});

test('product search and detail read the imported offers, with the lowest price as the list price', { skip }, async () => {
  const found = await productService.searchProducts({ q: 'TEST ONLY Product A', sort: 'price_asc', page: 1, pageSize: 10 });
  const item = found.items.find((i) => i.slug === 'test-only-phone-a');
  assert.ok(item, 'imported product must be searchable');
  // The price-change test ran earlier, so the lower shop-one price (950.00 INR) is now the best offer.
  assert.equal(item.bestPriceCents, 95000);
  assert.equal(item.offerCount, 2);
  const detail = await productService.getProductBySlug('test-only-phone-a');
  assert.equal(detail.offers.length, 2);
  assert.equal(detail.offers[0].priceCents, 95000, 'after the price change, the lower price is first');
});

test('listing prices compare one currency only: a cheaper USD offer never becomes the INR price', { skip }, async () => {
  const base = readFixture('TEST-ONLY-catalogue.csv')[0];
  await writeCatalogueRows([{
    ...base,
    retailerSlug: 'test-only-shop-usd',
    retailerName: 'TEST ONLY Shop USD',
    retailerWebsiteUrl: 'https://test-only-shop-usd.invalid/',
    productUrl: 'https://test-only-shop-usd.invalid/p/a',
    priceCents: 100, // 1.00 USD: numerically far below the INR offers
    currency: 'USD',
  }], { sourceFile: 'currency-probe' });

  const inr = await productService.searchProducts({ q: 'TEST ONLY Product A', sort: 'price_asc', page: 1, pageSize: 10 });
  const inrItem = inr.items.find((i) => i.slug === 'test-only-phone-a');
  assert.equal(inr.currency, 'INR', 'the market currency is the default');
  assert.equal(inrItem.bestPriceCents, 95000, 'the USD offer must not undercut INR prices');
  assert.equal(inrItem.currency, 'INR');
  assert.equal(inrItem.offerCount, 2, 'only INR offers are counted in an INR listing');

  const usd = await productService.searchProducts({ q: 'TEST ONLY Product A', currency: 'USD', sort: 'price_asc', page: 1, pageSize: 10 });
  const usdItem = usd.items.find((i) => i.slug === 'test-only-phone-a');
  assert.equal(usdItem.bestPriceCents, 100);
  assert.equal(usdItem.currency, 'USD');

  // A max-price filter is applied in the listing currency too.
  const cheapInr = await productService.searchProducts({ q: 'TEST ONLY Product A', maxPrice: 1000, sort: 'price_asc', page: 1, pageSize: 10 });
  assert.equal(cheapInr.items.length, 0, 'a 10.00 INR ceiling must not match because of a 1.00 USD offer');
});

test('listing prices ignore inactive retailers and out-of-stock offers', { skip }, async () => {
  await query("UPDATE retailers SET is_active = 0 WHERE slug = 'test-only-shop-one'");
  try {
    const found = await productService.searchProducts({ q: 'TEST ONLY Product A', sort: 'price_asc', page: 1, pageSize: 10 });
    const item = found.items.find((i) => i.slug === 'test-only-phone-a');
    // Only shop two remains, and its offer is out of stock: there is no "from" price to show.
    assert.equal(item.bestPriceCents, null);
    assert.equal(item.offerCount, 1);
    assert.equal(item.inStockOfferCount, 0);
  } finally {
    await query("UPDATE retailers SET is_active = 1 WHERE slug = 'test-only-shop-one'");
  }
});

test('search treats % and _ as literal characters', { skip }, async () => {
  const percent = await productService.searchProducts({ q: '%', sort: 'name', page: 1, pageSize: 10 });
  assert.equal(percent.total, 0, '"%" must not match every product');
  const underscore = await productService.searchProducts({ q: '_', sort: 'name', page: 1, pageSize: 10 });
  assert.equal(underscore.total, 0, '"_" must not match every product');
});

test('pool sessions run in UTC', { skip }, async () => {
  const [{ tz }] = await query('SELECT @@session.time_zone AS tz');
  assert.equal(tz, '+00:00');
});

test('register, authenticate and reject a wrong password, against MySQL', { skip }, async () => {
  const user = await authService.registerUser({
    email: 'tester@integration-test.invalid',
    password: 'correct-horse',
    displayName: 'Integration Tester',
  });
  const logged = await authService.authenticateUser({ email: 'tester@integration-test.invalid', password: 'correct-horse' });
  assert.equal(logged.id, user.id);
  await assert.rejects(
    () => authService.authenticateUser({ email: 'tester@integration-test.invalid', password: 'wrong-password' }),
    /Invalid email or password/,
  );
  await assert.rejects(
    () => authService.registerUser({ email: 'tester@integration-test.invalid', password: 'another-pass', displayName: 'Dup' }),
    /already exists/,
  );
  const [pref] = await query('SELECT currency, country FROM user_preferences WHERE user_id = ?', [user.id]);
  assert.equal(pref.currency, 'INR');
  assert.equal(pref.country, 'IN');
});

test('an outbound click is recorded against the offer and returns the plain retailer URL', { skip }, async () => {
  const [offer] = await query(
    `SELECT o.id FROM product_offers o JOIN products p ON p.id = o.product_id JOIN retailers r ON r.id = o.retailer_id
     WHERE p.slug = 'test-only-phone-a' AND r.slug = 'test-only-shop-one' LIMIT 1`,
  );
  const url = await clickService.recordOfferClick({ offerId: offer.id, userId: null, ip: '203.0.113.7', userAgent: 'test' });
  assert.equal(url, 'https://test-only-shop-one.invalid/p/a');
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM affiliate_clicks WHERE offer_id = ?', [offer.id]);
  assert.ok(Number(n) >= 1);
  const [stored] = await query('SELECT ip_hash FROM affiliate_clicks WHERE offer_id = ? LIMIT 1', [offer.id]);
  assert.match(stored.ip_hash, /^[a-f0-9]{64}$/, 'raw IP must not be stored');
});

test('the import CLI refuses test fixtures in production', { skip }, () => {
  const result = spawnSync(process.execPath, [path.join(serverRoot, 'scripts/import-catalogue.js'), path.join(fixtures, 'TEST-ONLY-catalogue.csv')], {
    cwd: serverRoot,
    env: { ...process.env, NODE_ENV: 'production', FINDWISEO_ALLOW_TEST_FIXTURES: '1', JWT_SECRET: 'x'.repeat(40), DB_PASSWORD: 'x', CLIENT_ORIGIN: 'https://example.invalid' },
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /production environment/);
});

test('the import CLI refuses test fixtures unless the opt-in and _test database are both present', { skip }, () => {
  const script = path.join(serverRoot, 'scripts/import-catalogue.js');
  const fixture = path.join(fixtures, 'TEST-ONLY-catalogue.csv');
  const withoutOptIn = spawnSync(process.execPath, [script, fixture], { cwd: serverRoot, env: { ...process.env, FINDWISEO_ALLOW_TEST_FIXTURES: '' }, encoding: 'utf8' });
  assert.equal(withoutOptIn.status, 1);
  assert.match(withoutOptIn.stderr, /FINDWISEO_ALLOW_TEST_FIXTURES=1/);

  const withOptIn = spawnSync(process.execPath, [script, fixture], {
    cwd: serverRoot,
    env: { ...process.env, FINDWISEO_ALLOW_TEST_FIXTURES: '1', NODE_ENV: 'development', DB_NAME: 'findwiseo_test' },
    encoding: 'utf8',
  });
  assert.equal(withOptIn.status, 0, withOptIn.stderr);
  assert.match(withOptIn.stdout, /Dry run/);
});
