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

// Google Sign-In is enabled with TEST-ONLY settings; Google itself is replaced by a local test double below.
process.env.GOOGLE_CLIENT_ID = 'test-only-client.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-only-client-secret-not-real';

// Read the environment before any module loads it. Keep the opt-in local to this suite.
const { env } = await import('../src/config/env.js');
const allowed = process.env.FINDWISEO_TEST_DB === '1' && /_test$/.test(env.db.database) && !env.isProduction;
const skip = allowed ? false : 'set FINDWISEO_TEST_DB=1, DB_NAME ending in _test, and NODE_ENV not production';

const { pool, query, withTransaction } = await import('../src/db/pool.js');
const { runMigrations, getMigrationStatus, listMigrationFiles } = await import('../src/db/migrate.js');
const { csvToRecords } = await import('../src/importers/csv.js');
const { validateCatalogueRecords } = await import('../src/importers/catalogueRules.js');
const { writeCatalogueRows } = await import('../src/importers/catalogueImport.js');
const productService = await import('../src/services/productService.js');
const authService = await import('../src/services/authService.js');
const clickService = await import('../src/services/clickService.js');
const { parseFeedConfig, prepareFeed } = await import('../src/feeds/feedConfig.js');
const { syncFeed } = await import('../src/feeds/syncFeed.js');
const { env: appEnv } = await import('../src/config/env.js');
const { registerAdapter } = await import('../src/services/retailerIntegrations/index.js');
const cuelinksSync = await import('../src/services/affiliate/cuelinksSync.js');
const userData = await import('../src/services/userDataService.js');
const assistant = await import('../src/services/assistantService.js');
const assistantUsage = await import('../src/services/assistant/usage.js');
const account = await import('../src/services/account/accountService.js');
const { sessionStore } = await import('../src/middleware/auth.js');
const { checkPriceAlerts } = await import('../src/services/alertService.js');
const { sendDueMessages } = await import('../src/services/notifications/outboxSender.js');
const rates = await import('../src/services/rates/ecbRates.js');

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
  await query("DELETE FROM support_tickets WHERE email LIKE '%@integration-test.invalid'");
  await query("DELETE FROM coupons WHERE description LIKE 'TEST ONLY%'");
  await query("DELETE FROM admin_audit_log WHERE admin_id IN (SELECT id FROM admin_users WHERE email LIKE '%@integration-test.invalid') OR admin_id IS NULL");
  await query("DELETE FROM admin_users WHERE email LIKE '%@integration-test.invalid'");
  await query("DELETE FROM products WHERE slug LIKE 'test-only-%'");
  await query("DELETE FROM retailers WHERE slug LIKE 'test-only-%'");
  await query("DELETE FROM categories WHERE slug LIKE 'test-only-%'");
  await query("DELETE FROM users WHERE email LIKE '%@integration-test.invalid' OR email LIKE '%@google-test.invalid'");
  await query("DELETE FROM import_runs WHERE source_name LIKE 'test-only-%' OR source_name LIKE 'TEST-ONLY-%'");
  await query("DELETE FROM affiliate_transactions WHERE campaign_name LIKE 'TEST ONLY%'");
  await query("DELETE FROM affiliate_campaigns WHERE name LIKE 'TEST ONLY%'");
  await query("DELETE FROM integration_state WHERE name LIKE 'cuelinks.%'");
  await query('DELETE FROM assistant_usage');
  await query("DELETE FROM notification_outbox WHERE subject LIKE '%TEST ONLY%' OR body LIKE '%TEST ONLY%' OR kind IS NOT NULL");
  await query("DELETE FROM exchange_rates WHERE source = 'ECB'");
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

test('migrations apply every file once, create the expected tables, and a second run has nothing to do', { skip }, async () => {
  const logged = [];
  await runMigrations({ log: (m) => logged.push(m) });
  const files = await listMigrationFiles();
  for (const file of files) assert.ok(logged.some((m) => m.includes(`applied  ${file}`)), `${file} must be applied`);

  const tables = (await query(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> 'schema_migrations'",
  )).map((r) => r.name).sort();
  for (const table of [
    'affiliate_clicks', 'categories', 'coupons', 'notification_outbox', 'price_alerts', 'price_history',
    'product_offers', 'products', 'retailers', 'user_preferences', 'users', 'wishlist_items', 'import_runs',
  ]) {
    assert.ok(tables.includes(table), `table ${table} must exist`);
  }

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
    assert.deepEqual(status.pending, await listMigrationFiles());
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
    productsMatchedByGtin: 0,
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

// ---- Phase 2: GTIN matching, feed provenance and price freshness ----

const gtinRow = (overrides) => ({
  ...readFixture('TEST-ONLY-catalogue.csv')[0],
  categorySlug: null,
  categoryName: null,
  specs: null,
  gtin: '04006381333931',
  ...overrides,
});

test('an offer with a known GTIN attaches to the stored product instead of creating a duplicate', { skip }, async () => {
  await writeCatalogueRows([gtinRow({ productSlug: 'test-only-gtin-a', productName: 'TEST ONLY GTIN product', productUrl: 'https://test-only-shop-one.invalid/g' })], { sourceFile: 'test-only-gtin-1' });
  const counts = await writeCatalogueRows([gtinRow({
    productSlug: 'test-only-gtin-other-name',
    productName: 'TEST ONLY Same item, other retailer title',
    retailerSlug: 'test-only-shop-two',
    retailerName: 'TEST ONLY Shop Two',
    retailerWebsiteUrl: 'https://test-only-shop-two.invalid/',
    productUrl: 'https://test-only-shop-two.invalid/g',
    priceCents: 88800,
  })], { sourceFile: 'test-only-gtin-2' });
  assert.equal(counts.productsMatchedByGtin, 1);
  assert.equal(counts.productsCreated, 0);

  const detail = await productService.getProductBySlug('test-only-gtin-a');
  assert.equal(detail.name, 'TEST ONLY GTIN product', 'the stored product keeps its own attributes');
  assert.equal(detail.gtin, '04006381333931');
  assert.equal(detail.offers.length, 2, 'both retailers now offer the same product');
  assert.equal(detail.offers[0].priceCents, 88800);
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM products WHERE slug = 'test-only-gtin-other-name'");
  assert.equal(Number(n), 0);
});

test('a slug stored with a different GTIN stops the import and nothing is written', { skip }, async () => {
  await assert.rejects(
    () => writeCatalogueRows([gtinRow({ productSlug: 'test-only-gtin-a', gtin: '00036000291452' })], { sourceFile: 'test-only-gtin-3' }),
    /different GTIN/,
  );
  const [{ gtin }] = await query("SELECT gtin FROM products WHERE slug = 'test-only-gtin-a'");
  assert.equal(gtin, '04006381333931');
});

test('a committed feed sync writes through the importer and records its provenance', { skip }, async () => {
  const feed = parseFeedConfig({ feeds: [{
    name: 'test-only-feed',
    format: 'csv',
    url: 'https://feeds.test-only.invalid/catalogue.csv',
    columns: { product_name: 'Title', product_url: 'Link', price: 'Price', in_stock: 'Stock' },
    constants: { retailer_slug: 'test-only-feed-shop', retailer_name: 'TEST ONLY Feed Shop', retailer_website_url: 'https://test-only-feed-shop.invalid/', currency: 'INR' },
    productSlug: { from: 'Id', prefix: 'test-only-feed-shop' },
    priceFormat: 'localised',
  }] }).feeds[0];
  const csv = 'Id,Title,Link,Price,Stock\nF-1,TEST ONLY Feed Item,https://test-only-feed-shop.invalid/f1,"₹4,999",yes\n';
  // Test double for the network: serves the CSV above.
  const fetchImpl = async () => new Response(csv, { status: 200 });
  const summary = await syncFeed(feed, prepareFeed(feed, {}), {
    commit: true,
    fetchImpl,
    environment: { FINDWISEO_ALLOW_TEST_FIXTURES: '1', DB_NAME: appEnv.db.database, NODE_ENV: 'test' },
  });
  assert.equal(summary.status, 'ok', JSON.stringify(summary.errors));
  assert.ok(summary.runId > 0);

  const [run] = await query('SELECT source_type, source_name, status, rows_read, rows_written, finished_at FROM import_runs WHERE id = ?', [summary.runId]);
  assert.equal(run.source_type, 'feed');
  assert.equal(run.source_name, 'test-only-feed');
  assert.equal(run.status, 'succeeded');
  assert.equal(Number(run.rows_written), 1);
  assert.ok(run.finished_at);

  const [offer] = await query(
    "SELECT o.price_cents, o.source_ref FROM product_offers o JOIN products p ON p.id = o.product_id WHERE p.slug = 'test-only-feed-shop-f-1'",
  );
  assert.equal(Number(offer.price_cents), 499900);
  assert.equal(offer.source_ref, `feed:test-only-feed#run${summary.runId}:2`);
});

test('an offer older than OFFER_MAX_AGE_HOURS is hidden from listings, product pages and comparisons', { skip }, async () => {
  const hours = appEnv.catalogue.offerMaxAgeHours + 1;
  await query(
    `UPDATE product_offers o JOIN products p ON p.id = o.product_id SET o.last_checked_at = NOW() - INTERVAL ? HOUR
     WHERE p.slug = 'test-only-phone-b'`,
    [hours],
  );
  const detail = await productService.getProductBySlug('test-only-phone-b');
  assert.equal(detail.offers.length, 0, 'a stale price is not shown');
  const found = await productService.searchProducts({ q: 'TEST ONLY Product B', sort: 'name', page: 1, pageSize: 10 });
  const item = found.items.find((i) => i.slug === 'test-only-phone-b');
  assert.equal(item.bestPriceCents, null);
  assert.equal(item.offerCount, 0);

  // Price history is a record of the past, so it is still available.
  const history = await productService.getPriceHistory('test-only-phone-b', 365);
  assert.ok(history.points.length >= 1);
});

test('the in-stock filter keeps only products with a current in-stock offer', { skip }, async () => {
  const all = await productService.searchProducts({ q: 'TEST ONLY', sort: 'name', page: 1, pageSize: 50 });
  const inStock = await productService.searchProducts({ q: 'TEST ONLY', inStock: true, sort: 'name', page: 1, pageSize: 50 });
  assert.ok(inStock.total < all.total, 'the stale product B drops out');
  assert.ok(inStock.items.every((i) => i.inStockOfferCount > 0));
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
    env: { ...process.env, NODE_ENV: 'production', FINDWISEO_ALLOW_TEST_FIXTURES: '1', JWT_SECRET: 'x'.repeat(40), DB_PASSWORD: 'x', CLIENT_ORIGIN: 'https://example.invalid', APP_URL: 'https://example.invalid', MAIL_TRANSPORT: 'disabled' },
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

// ---- Phase 4: full-text search, category tree, retailer filter, autocomplete ----

test('full-text search ranks by relevance and needs every word', { skip }, async () => {
  const base = gtinRow({ gtin: null, categorySlug: null, categoryName: null });
  await writeCatalogueRows([
    { ...base, productSlug: 'test-only-ft-kettle', productName: 'TEST ONLY Steel Kettle', description: 'TEST ONLY kettle kettle steel', productUrl: 'https://test-only-shop-one.invalid/k1' },
    { ...base, productSlug: 'test-only-ft-mug', productName: 'TEST ONLY Steel Mug', description: 'TEST ONLY mug for a kettle set', productUrl: 'https://test-only-shop-one.invalid/k2' },
  ], { sourceFile: 'test-only-ft' });

  const both = await productService.searchProducts({ q: 'steel kettle', sort: 'relevance', page: 1, pageSize: 10 });
  assert.deepEqual(both.items.map((i) => i.slug).slice(0, 2), ['test-only-ft-kettle', 'test-only-ft-mug'], 'the kettle ranks above the mug');
  const allWords = await productService.searchProducts({ q: 'steel mug', sort: 'relevance', page: 1, pageSize: 10 });
  assert.deepEqual(allWords.items.map((i) => i.slug), ['test-only-ft-mug']);
  const prefix = await productService.searchProducts({ q: 'kett', sort: 'relevance', page: 1, pageSize: 10 });
  assert.ok(prefix.items.some((i) => i.slug === 'test-only-ft-kettle'), 'prefix matching');
  const stop = await productService.searchProducts({ q: 'the kettle', sort: 'relevance', page: 1, pageSize: 10 });
  assert.ok(stop.total >= 1, 'a stopword in the query does not empty the results');
});

test('a category filter includes subcategories, and loops are refused', { skip }, async () => {
  const base = gtinRow({ gtin: null });
  await writeCatalogueRows([{
    ...base, productSlug: 'test-only-headphones-1', productName: 'TEST ONLY Headphones', productUrl: 'https://test-only-shop-one.invalid/h1',
    categorySlug: 'test-only-headphones', categoryName: 'TEST ONLY Headphones', parentCategorySlug: 'test-only-audio', parentCategoryName: 'TEST ONLY Audio',
  }], { sourceFile: 'test-only-cats-1' });
  await writeCatalogueRows([{
    ...base, productSlug: 'test-only-speaker-1', productName: 'TEST ONLY Speaker', productUrl: 'https://test-only-shop-one.invalid/s1',
    categorySlug: 'test-only-audio', categoryName: 'TEST ONLY Audio', parentCategorySlug: 'test-only-electronics', parentCategoryName: 'TEST ONLY Electronics',
  }], { sourceFile: 'test-only-cats-2' });

  const top = await productService.searchProducts({ category: 'test-only-electronics', sort: 'name', page: 1, pageSize: 10 });
  assert.deepEqual(top.items.map((i) => i.slug).sort(), ['test-only-headphones-1', 'test-only-speaker-1']);
  const leaf = await productService.searchProducts({ category: 'test-only-headphones', sort: 'name', page: 1, pageSize: 10 });
  assert.deepEqual(leaf.items.map((i) => i.slug), ['test-only-headphones-1']);

  const cats = await productService.listCategories();
  const electronics = cats.find((c) => c.slug === 'test-only-electronics');
  assert.equal(electronics.productCount, 2, 'parent counts include subcategory products');
  assert.equal(cats.find((c) => c.slug === 'test-only-headphones').parentId, cats.find((c) => c.slug === 'test-only-audio').id);

  await assert.rejects(() => writeCatalogueRows([{
    ...base, productSlug: 'test-only-loop', productName: 'TEST ONLY Loop', productUrl: 'https://test-only-shop-one.invalid/l',
    categorySlug: 'test-only-electronics', categoryName: 'TEST ONLY Electronics', parentCategorySlug: 'test-only-headphones', parentCategoryName: 'TEST ONLY Headphones',
  }], { sourceFile: 'test-only-cats-3' }), /category loop/);
});

test('the retailer filter keeps products that retailer currently offers', { skip }, async () => {
  const two = await productService.searchProducts({ retailer: 'test-only-shop-two', sort: 'name', page: 1, pageSize: 50 });
  assert.ok(two.items.length >= 1);
  for (const item of two.items) {
    const detail = await productService.getProductBySlug(item.slug);
    assert.ok(detail.offers.some((o) => o.retailer.slug === 'test-only-shop-two'));
  }
  const retailers = await productService.listRetailers();
  assert.ok(retailers.find((r) => r.slug === 'test-only-shop-two').productCount >= 1);
});

test('autocomplete returns catalogue product names and brands', { skip }, async () => {
  const s = await productService.suggestProducts('steel ket');
  assert.ok(s.some((x) => x.type === 'product' && x.slug === 'test-only-ft-kettle'));
  const brand = await productService.suggestProducts('TEST ONLY Br');
  assert.ok(brand.some((x) => x.type === 'brand' && x.label === 'TEST ONLY Brand'));
  const short = await productService.suggestProducts('TE');
  assert.ok(short.length > 0, 'two characters use the prefix fallback');
});

// ---- Phase 3: Cuelinks click tracking, campaigns, offers, transactions and postbacks ----
// The Cuelinks API is replaced by a test double that returns the documented response shapes with TEST-ONLY values.
// These tests run last because they register an affiliate adapter for a test-only retailer.

let trackedClickId = null;

test('an affiliate click stores its sub ID, network and campaign, and returns the tracking URL', { skip }, async () => {
  registerAdapter('test-only-shop-one', {
    name: 'cuelinks',
    isConfigured: () => true,
    buildAffiliateUrl: async (url, ctx) => ({
      url: `https://linksredirect.test-only.invalid/?subid=${ctx.subId}&url=${encodeURIComponent(url)}`,
      affiliated: true,
      network: 'cuelinks',
      campaignId: 9001,
    }),
  });
  const [offer] = await query(
    `SELECT o.id FROM product_offers o JOIN products p ON p.id = o.product_id JOIN retailers r ON r.id = o.retailer_id
     WHERE p.slug = 'test-only-phone-a' AND r.slug = 'test-only-shop-one' LIMIT 1`,
  );
  const url = await clickService.recordOfferClick({ offerId: offer.id, userId: null, ip: '203.0.113.9', userAgent: 'test' });
  const [click] = await query('SELECT id, network, affiliated, network_campaign_id, sub_id FROM affiliate_clicks ORDER BY id DESC LIMIT 1');
  trackedClickId = Number(click.id);
  assert.equal(url, `https://linksredirect.test-only.invalid/?subid=fw${trackedClickId}&url=${encodeURIComponent('https://test-only-shop-one.invalid/p/a')}`);
  assert.equal(click.network, 'cuelinks');
  assert.equal(Number(click.affiliated), 1);
  assert.equal(Number(click.network_campaign_id), 9001);
  assert.equal(click.sub_id, `fw${trackedClickId}`);
});

const testCampaigns = [
  { id: 9001, name: 'TEST ONLY Shop One Campaign', url: 'https://test-only-shop-one.invalid/', domain: 'test-only-shop-one.invalid', campaign_type: 'CPS', access_status: 'approved', payout_type: 'percentage', payout: '5', payout_currency: 'INR', deeplink_allowed: true, sub_ids_allowed: true, cookie_duration: '30 days', updated_at: '2026-11-01T00:00:00Z' },
  { id: 9002, name: 'TEST ONLY New Merchant', url: 'https://test-only-cl-merchant.invalid/', domain: 'test-only-cl-merchant.invalid', campaign_type: 'CPS', access_status: 'open', deeplink_allowed: true, sub_ids_allowed: true, updated_at: '2026-11-01T00:00:00Z' },
];
const testOffers = [
  { id: 501, title: 'TEST ONLY 10% off accessories', description: 'TEST ONLY offer text', coupon_code: 'TESTONLY10', offer_type: 'coupon', campaign_id: 9001, tracking_url: 'https://clnk.test-only.invalid/?cid=1&url=x', start_date: '2026-11-01', end_date: '2099-12-31' },
  { id: 502, title: 'TEST ONLY deal', description: null, coupon_code: null, offer_type: 'deal', campaign_id: 9002, tracking_url: 'https://clnk.test-only.invalid/?cid=1&url=y', start_date: '2026-11-01', end_date: '2099-12-31' },
  { id: 503, title: 'TEST ONLY unknown merchant', offer_type: 'deal', campaign_id: 123456, tracking_url: 'https://clnk.test-only.invalid/z', start_date: '2026-11-01', end_date: '2099-12-31' },
];
const fakeClient = (overrides = {}) => ({
  listCampaigns: async () => testCampaigns,
  listOffers: async () => testOffers,
  listTransactions: async () => [],
  ...overrides,
});

test('campaign sync stores campaigns and links them to retailers by domain', { skip }, async () => {
  const counts = await cuelinksSync.syncCampaigns({ client: fakeClient(), country: 'IN' });
  assert.deepEqual(counts, { received: 2, upserted: 2, matchedToRetailer: 1, skipped: 0 });
  const rows = await query("SELECT c.external_id, c.access_status, r.slug FROM affiliate_campaigns c LEFT JOIN retailers r ON r.id = c.retailer_id WHERE c.name LIKE 'TEST ONLY%' ORDER BY c.external_id");
  assert.equal(rows[0].slug, 'test-only-shop-one');
  assert.equal(rows[0].access_status, 'approved');
  assert.equal(rows[1].slug, null);
  // A second sync updates in place.
  await cuelinksSync.syncCampaigns({ client: fakeClient(), country: 'IN' });
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM affiliate_campaigns WHERE name LIKE 'TEST ONLY%'");
  assert.equal(Number(n), 2);
});

test('offer sync fills the Deals page from Cuelinks offers and switches off offers no longer listed', { skip }, async () => {
  const counts = await cuelinksSync.syncOffers({ client: fakeClient() });
  assert.equal(counts.upserted, 2);
  assert.equal(counts.skippedUnknownCampaign, 1, 'an offer for an unknown campaign is not shown');

  let deals = (await userData.listActiveCoupons()).filter((c) => c.description.startsWith('TEST ONLY'));
  assert.equal(deals.length, 2);
  const coupon = deals.find((c) => c.code === 'TESTONLY10');
  assert.equal(coupon.retailer.slug, 'test-only-shop-one');
  assert.equal(coupon.trackingUrl, 'https://clnk.test-only.invalid/?cid=1&url=x');
  assert.equal(coupon.offerType, 'coupon');
  const deal = deals.find((c) => c.offerType === 'deal');
  assert.equal(deal.retailer.slug, 'test-only-cl-merchant-invalid', 'a retailer is created from the campaign itself');

  const again = await cuelinksSync.syncOffers({ client: fakeClient({ listOffers: async () => [testOffers[0]] }) });
  assert.equal(again.deactivated, 1);
  deals = (await userData.listActiveCoupons()).filter((c) => c.description.startsWith('TEST ONLY'));
  assert.deepEqual(deals.map((c) => c.code), ['TESTONLY10']);

  const empty = await cuelinksSync.syncOffers({ client: fakeClient({ listOffers: async () => [] }) });
  assert.equal(empty.deactivated, 0, 'an empty listing never switches every offer off');
  assert.ok(empty.deactivationSkipped);
});

test('transaction sync matches sales to clicks through the sub ID and is idempotent', { skip }, async () => {
  const transactions = [
    { id: 70001, campaign_id: 9001, campaign_name: 'TEST ONLY Shop One Campaign', campaign_type: 'CPS', transaction_date: '2026-11-10', status: 'pending', sale_amount: '1250', currency: 'INR', user_commission: '62.5', sub_id: `fw${trackedClickId}`, created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z' },
    { id: 70002, campaign_id: 9001, campaign_name: 'TEST ONLY Shop One Campaign', transaction_date: '2026-11-10', status: 'validated', sale_amount: '999.99', currency: 'INR', user_commission: '20', sub_id: 'someone-else', created_at: '2026-11-10T11:00:00Z', updated_at: '2026-11-11T09:30:00Z' },
  ];
  let received;
  const client = fakeClient({ listTransactions: async (params) => { received = params; return transactions; } });
  const counts = await cuelinksSync.syncTransactions({ client });
  assert.deepEqual(counts, { received: 2, upserted: 2, matchedToClick: 1, skipped: 0 });
  assert.equal(received.updated_since, undefined, 'first run uses the API default window');

  const [t] = await query('SELECT status, sale_amount_cents, commission_cents, click_id, received_via FROM affiliate_transactions WHERE external_id = 70001');
  assert.equal(t.status, 'pending');
  assert.equal(Number(t.sale_amount_cents), 125000);
  assert.equal(Number(t.commission_cents), 6250);
  assert.equal(Number(t.click_id), trackedClickId);
  assert.equal(t.received_via, 'api');

  await cuelinksSync.syncTransactions({ client });
  assert.equal(received.updated_since, '2026-11-11T09:30:00.000Z', 'the next run continues from the newest updated_at');
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM affiliate_transactions WHERE campaign_name LIKE 'TEST ONLY%'");
  assert.equal(Number(n), 2);
});

test('a postback adds a new transaction but never overwrites a newer API record', { skip }, async () => {
  const stale = await cuelinksSync.recordTransactionPostback({ transaction_id: '70001', status: 'rejected', campaign_name: 'TEST ONLY Shop One Campaign', aff_sub: `fw${trackedClickId}` });
  assert.equal(stale.ok, true);
  const [kept] = await query('SELECT status FROM affiliate_transactions WHERE external_id = 70001');
  assert.equal(kept.status, 'pending', 'postback order is not guaranteed; the API record stands until the next API sync');

  const fresh = await cuelinksSync.recordTransactionPostback({ transaction_id: '70003', status: 'pending', campaign_id: '9001', campaign_name: 'TEST ONLY Shop One Campaign', sale_amount: '500.5', user_commission: '25', currency: 'INR', aff_sub: `fw${trackedClickId}`, transaction_date: '2026-11-11' });
  assert.equal(fresh.clickId, trackedClickId);
  const [row] = await query('SELECT status, sale_amount_cents, received_via FROM affiliate_transactions WHERE external_id = 70003');
  assert.equal(row.received_via, 'postback');
  assert.equal(Number(row.sale_amount_cents), 50050);

  const later = await cuelinksSync.recordTransactionPostback({ transaction_id: '70003', status: 'validated' });
  assert.equal(later.ok, true);
  const [updated] = await query('SELECT status FROM affiliate_transactions WHERE external_id = 70003');
  assert.equal(updated.status, 'validated', 'postbacks update records that came from postbacks');

  assert.equal((await cuelinksSync.recordTransactionPostback({ transaction_id: '1', status: 'approved' })).ok, false);
});

test('the affiliate report summarises clicks and transactions from the database', { skip }, async () => {
  const report = await cuelinksSync.affiliateReport({ days: 3650 });
  assert.ok(report.clicks.total >= 2);
  assert.ok(report.clicks.affiliated >= 1);
  const pending = report.transactions.find((t) => t.status === 'pending' && t.currency === 'INR');
  assert.ok(pending && pending.matchedToClick >= 1);
});

// ---- Phase 5: AI assistant grounding, answer checks and daily cap ----
// A recording provider stands in for Gemini, so the test can see exactly what the model would receive.

function recordingProvider(reply) {
  const seen = [];
  return {
    seen,
    provider: {
      name: 'test-provider',
      isConfigured: () => true,
      answer: async (input) => {
        seen.push(input);
        return typeof reply === 'function' ? reply(input) : reply;
      },
    },
  };
}

test('the assistant retrieves catalogue products for a natural-language question and grounds the answer in them', { skip }, async () => {
  const { seen, provider } = recordingProvider(({ context }) => {
    const kettle = context.products.find((p) => p.slug === 'test-only-ft-kettle');
    return { text: `TEST ONLY Steel Kettle is ₹${kettle.offers[0].price} at ${kettle.offers[0].retailer}.`, productIds: [kettle.id, 999999] };
  });
  assistant.registerAssistantProvider(provider);
  const result = await assistant.answerShoppingQuestion({ question: 'is there a steel kettle for my kitchen?', history: [], contextProductIds: [] });

  const context = seen[0].context;
  assert.ok(context.products.some((p) => p.slug === 'test-only-ft-kettle'), 'natural-language full-text retrieval');
  const kettle = context.products.find((p) => p.slug === 'test-only-ft-kettle');
  assert.ok(kettle.offers.length >= 1 && kettle.offers.every((o) => typeof o.price === 'string'));
  assert.ok(kettle.priceHistory90Days, 'recorded price history is included');
  assert.equal(result.verified, true);
  assert.match(result.text, /TEST ONLY Steel Kettle is ₹/);
  assert.deepEqual(result.products.map((p) => p.slug), ['test-only-ft-kettle'], 'ids not in the context are dropped');
  assert.equal(result.products[0].bestOffer.currency, 'INR', 'cards carry database prices');
});

test('an answer with a price that is not in the catalogue is withheld', { skip }, async () => {
  const { provider } = recordingProvider(({ context }) => ({ text: 'Big sale: only ₹1 today!', productIds: [context.products[0].id] }));
  assistant.registerAssistantProvider(provider);
  const result = await assistant.answerShoppingQuestion({ question: 'steel kettle deal', history: [], contextProductIds: [] });
  assert.equal(result.verified, false);
  assert.doesNotMatch(result.text, /₹1 today/);
  assert.ok(result.products.length >= 1, 'verified product cards are still shown');
});

test('follow-up questions keep the previous products and pass the conversation history', { skip }, async () => {
  const [mug] = await query("SELECT id FROM products WHERE slug = 'test-only-ft-mug'");
  const { seen, provider } = recordingProvider({ text: 'Here is the comparison.', productIds: [] });
  assistant.registerAssistantProvider(provider);
  const history = [{ role: 'user', text: 'mugs?' }, { role: 'assistant', text: 'One mug matches.' }];
  await assistant.answerShoppingQuestion({ question: 'compare it with a kettle', history, contextProductIds: [Number(mug.id)] });
  assert.equal(seen[0].context.products[0].slug, 'test-only-ft-mug', 'previous products come first');
  assert.deepEqual(seen[0].history, history);
});

test('with no matching products the assistant says so without calling the provider or using quota', { skip }, async () => {
  const before = await assistantUsage.assistantUsageToday();
  const { seen, provider } = recordingProvider({ text: 'x', productIds: [] });
  assistant.registerAssistantProvider(provider);
  const result = await assistant.answerShoppingQuestion({ question: 'zzqxv unobtainium widget', history: [], contextProductIds: [] });
  assert.equal(seen.length, 0);
  assert.equal(result.grounded, false);
  assert.match(result.text, /No products/);
  assert.deepEqual(await assistantUsage.assistantUsageToday(), before);
});

test('the daily request cap is enforced across calls and provider failures are counted', { skip }, async () => {
  await query('DELETE FROM assistant_usage');
  await query("DELETE FROM notification_outbox WHERE subject LIKE '%TEST ONLY%' OR body LIKE '%TEST ONLY%' OR kind IS NOT NULL");
  await query("DELETE FROM exchange_rates WHERE source = 'ECB'");
  assert.equal(await assistantUsage.reserveAssistantRequest(2), true);
  assert.equal(await assistantUsage.reserveAssistantRequest(2), true);
  assert.equal(await assistantUsage.reserveAssistantRequest(2), false, 'the third request in a day is refused at limit 2');

  await query('UPDATE assistant_usage SET requests = ? WHERE usage_date = CURDATE()', [appEnv.ai.dailyRequestLimit]);
  const { provider } = recordingProvider({ text: 'x', productIds: [] });
  assistant.registerAssistantProvider(provider);
  await assert.rejects(assistant.answerShoppingQuestion({ question: 'steel kettle', history: [], contextProductIds: [] }), (e) => e.status === 503 && /daily limit/.test(e.message));

  await query('DELETE FROM assistant_usage');
  await query("DELETE FROM notification_outbox WHERE subject LIKE '%TEST ONLY%' OR body LIKE '%TEST ONLY%' OR kind IS NOT NULL");
  await query("DELETE FROM exchange_rates WHERE source = 'ECB'");
  assistant.registerAssistantProvider({ name: 'failing', isConfigured: () => true, answer: async () => { throw Object.assign(new Error('rate limited'), { status: 429 }); } });
  const originalError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(assistant.answerShoppingQuestion({ question: 'steel kettle', history: [], contextProductIds: [] }), (e) => e.status === 503 && /busy/.test(e.message));
  } finally {
    console.error = originalError;
  }
  const usage = await assistantUsage.assistantUsageToday();
  assert.equal(usage.requests, 1);
  assert.equal(usage.failures, 1);
});

// ---- Phase 6: email verification, password reset, deletion, export, alerts, outbox, rates, markets ----

const tokenFrom = (body, path) => decodeURIComponent(new RegExp(`/${path}\\?token=([^\\s]+)`).exec(body)[1]);
const lastMail = async (userId, kind) => (await query('SELECT id, subject, body FROM notification_outbox WHERE user_id = ? AND kind = ? ORDER BY id DESC LIMIT 1', [userId, kind]))[0];

test('registration queues a confirmation email whose link verifies the address exactly once', { skip }, async () => {
  const user = await authService.registerUser({ email: 'verify@integration-test.invalid', password: 'correct-horse-1', displayName: 'TEST ONLY Verify' });
  assert.equal(user.emailVerified, false);
  await account.sendVerificationEmail(user.id);
  const mail = await lastMail(user.id, 'verify-email');
  const token = tokenFrom(mail.body, 'verify-email');
  const [stored] = await query('SELECT token_hash FROM auth_tokens WHERE user_id = ?', [user.id]);
  assert.notEqual(stored.token_hash, token, 'only the hash is stored');

  await account.verifyEmail(token);
  assert.equal((await authService.getUserById(user.id)).emailVerified, true);
  await assert.rejects(account.verifyEmail(token), /invalid or has expired/, 'a link works once');
  await assert.rejects(account.verifyEmail('x'.repeat(43)), /invalid or has expired/);
});

test('password reset: no hint for unknown emails, new password works, and every old session is invalidated', { skip }, async () => {
  const before = (await query('SELECT COUNT(*) AS n FROM notification_outbox'))[0].n;
  await account.requestPasswordReset('nobody@integration-test.invalid');
  assert.equal((await query('SELECT COUNT(*) AS n FROM notification_outbox'))[0].n, before, 'no email for an unknown address');

  const user = await authService.authenticateUser({ email: 'verify@integration-test.invalid', password: 'correct-horse-1' });
  const versionBefore = await sessionStore.currentVersion(user.id);
  await account.requestPasswordReset('verify@integration-test.invalid');
  const token = tokenFrom((await lastMail(user.id, 'password-reset')).body, 'reset-password');
  await account.resetPassword(token, 'brand-new-pass-2');

  assert.equal(await sessionStore.currentVersion(user.id), versionBefore + 1, 'existing sessions are revoked');
  await assert.rejects(authService.authenticateUser({ email: 'verify@integration-test.invalid', password: 'correct-horse-1' }), /Invalid/);
  assert.ok(await authService.authenticateUser({ email: 'verify@integration-test.invalid', password: 'brand-new-pass-2' }));
  await assert.rejects(account.resetPassword(token, 'another-pass-3'), /invalid or has expired/);
});

test('price alerts email verified users once per drop, and respect opt-out and unverified addresses', { skip }, async () => {
  const verified = await authService.authenticateUser({ email: 'verify@integration-test.invalid', password: 'brand-new-pass-2' });
  const [productA] = await query("SELECT id FROM products WHERE slug = 'test-only-phone-a'");
  const best = (await productService.getProductBySlug('test-only-phone-a')).offers.find((o) => o.inStock && o.currency === 'INR');
  await userData.createAlert(verified.id, Number(productA.id), best.priceCents + 100, 'INR');

  const unverified = await authService.registerUser({ email: 'unverified@integration-test.invalid', password: 'correct-horse-1', displayName: 'TEST ONLY U' });
  await userData.createAlert(unverified.id, Number(productA.id), best.priceCents + 100, 'INR');

  const first = await checkPriceAlerts();
  assert.equal(first.notified, 1);
  assert.equal(first.skippedUnverified, 1);
  const mail = await lastMail(verified.id, 'price-alert');
  assert.match(mail.body, /TEST ONLY Product A/);
  assert.match(mail.body, /\/unsubscribe\?u=\d+&t=/);

  assert.equal((await checkPriceAlerts()).notified, 0, 'same price: no repeat email');

  await query('UPDATE product_offers SET price_cents = price_cents - 500 WHERE id = ?', [best.id]);
  assert.equal((await checkPriceAlerts()).notified, 1, 'a further drop notifies again');

  const [{ u, t }] = [{ u: verified.id, t: (await import('../src/services/account/tokens.js')).unsubscribeSignature(verified.id) }];
  await account.unsubscribeFromAlerts(u, t);
  await query('UPDATE product_offers SET price_cents = price_cents - 500 WHERE id = ?', [best.id]);
  const optedOut = await checkPriceAlerts();
  assert.equal(optedOut.notified, 0);
  assert.equal(optedOut.skippedOptedOut, 1);
  await query('UPDATE product_offers SET price_cents = price_cents + 1000 WHERE id = ?', [best.id]);
});

test('the outbox sender delivers, retries with backoff, and fails messages without a recipient', { skip }, async () => {
  const sent = [];
  const ok = { name: 'test', send: async (m) => { sent.push(m); } };
  const first = await sendDueMessages({ transport: ok, contactInbox: '' });
  assert.ok(first.sent >= 1);
  assert.ok(sent.every((m) => m.to && m.subject && m.text));

  const { queueEmail, queueContactMessage } = await import('../src/services/notificationService.js');
  const id = await queueEmail({ recipient: 'retry@integration-test.invalid', subject: 'TEST ONLY retry', body: 'TEST ONLY', kind: 'test' });
  const failing = { name: 'test', send: async () => { throw new Error('smtp 421 try later'); } };
  const r = await sendDueMessages({ transport: failing });
  assert.equal(r.retried, 1);
  const [row] = await query('SELECT status, attempts, last_error, next_attempt_at > NOW() AS later FROM notification_outbox WHERE id = ?', [id]);
  assert.deepEqual([row.status, Number(row.attempts), row.last_error, Number(row.later)], ['pending', 1, 'smtp 421 try later', 1]);
  assert.equal((await sendDueMessages({ transport: ok })).sent, 0, 'not retried before its backoff time');

  const contactId = await queueContactMessage({ name: 'TEST ONLY', email: 'sender@integration-test.invalid', message: 'TEST ONLY message' });
  await sendDueMessages({ transport: ok, contactInbox: '' });
  const [contact] = await query('SELECT status, last_error FROM notification_outbox WHERE id = ?', [contactId]);
  assert.equal(contact.status, 'failed');
  assert.match(contact.last_error, /CONTACT_INBOX/);
});

test('account export contains the account data and no secrets; deletion needs the password and removes the account', { skip }, async () => {
  const user = await authService.authenticateUser({ email: 'verify@integration-test.invalid', password: 'brand-new-pass-2' });
  const [productA] = await query("SELECT id FROM products WHERE slug = 'test-only-phone-a'");
  await userData.addToWishlist(user.id, Number(productA.id));

  const data = await account.exportAccountData(user.id);
  assert.equal(data.account.email, 'verify@integration-test.invalid');
  assert.equal(data.wishlist.length, 1);
  assert.ok(data.priceAlerts.length >= 1);
  const text = JSON.stringify(data);
  assert.ok(!/password_hash|token_hash|ip_hash/.test(text));

  await assert.rejects(account.deleteAccount(user.id, 'wrong-password'), /Password is incorrect/);
  await account.deleteAccount(user.id, 'brand-new-pass-2');
  assert.equal(await authService.getUserById(user.id), null);
  assert.equal(await sessionStore.currentVersion(user.id), null, 'no session can survive');
  const [left] = await query('SELECT (SELECT COUNT(*) FROM wishlist_items WHERE user_id = ?) AS w, (SELECT COUNT(*) FROM price_alerts WHERE user_id = ?) AS a, (SELECT COUNT(*) FROM notification_outbox WHERE user_id = ?) AS m', [user.id, user.id, user.id]);
  assert.deepEqual([Number(left.w), Number(left.a), Number(left.m)], [0, 0, 0]);
});

test('ECB rates are stored and served only while recent', { skip }, async () => {
  const today = (await query('SELECT CURDATE() AS d'))[0].d;
  const iso = today instanceof Date ? today.toISOString().slice(0, 10) : String(today);
  await rates.storeRates({ date: iso, rates: { USD: 1.1127, INR: 104.254, GBP: 0.83618, JPY: 177.18, CHF: 0.93 } });
  const latest = await rates.latestRates(['INR', 'USD', 'EUR', 'GBP']);
  assert.equal(latest.rates.EUR, 1);
  assert.equal(latest.rates.INR, 104.254);
  assert.equal(latest.rates.JPY, undefined, 'only requested currencies');
  await query("UPDATE exchange_rates SET rate_date = CURDATE() - INTERVAL 10 DAY WHERE source = 'ECB'");
  assert.equal(await rates.latestRates(['INR']), null, 'stale rates give no estimate at all');
});

test('market selection shows only retailers selling to that country, priced in its currency', { skip }, async () => {
  const base = gtinRow({ gtin: null, categorySlug: null, categoryName: null });
  await writeCatalogueRows([{
    ...base, productSlug: 'test-only-phone-a', retailerSlug: 'test-only-us-shop', retailerName: 'TEST ONLY US Shop',
    retailerWebsiteUrl: 'https://test-only-us-shop.invalid/', productUrl: 'https://test-only-us-shop.invalid/a', priceCents: 1999, currency: 'USD',
  }], { sourceFile: 'test-only-market' });
  await query("UPDATE retailers SET country = 'US' WHERE slug = 'test-only-us-shop'");

  const us = await productService.searchProducts({ q: 'TEST ONLY Product A', country: 'US', sort: 'name', page: 1, pageSize: 10 });
  const usItem = us.items.find((i) => i.slug === 'test-only-phone-a');
  assert.equal(us.currency, 'USD');
  assert.equal(usItem.bestPriceCents, 1999);
  assert.equal(usItem.offerCount, 1, 'Indian retailers are not part of the US market');

  const india = await productService.getProductBySlug('test-only-phone-a', { country: 'IN' });
  assert.ok(india.offers.every((o) => o.retailer.slug !== 'test-only-us-shop'), 'retailers without a country count as the launch market');
  const usDetail = await productService.getProductBySlug('test-only-phone-a', { country: 'US' });
  assert.deepEqual(usDetail.offers.map((o) => o.retailer.slug), ['test-only-us-shop']);
});

// ---- Phase 7: server-rendered product metadata, sitemap and readiness ----

test('product pages get server-rendered title, canonical URL and JSON-LD from database rows only', { skip }, async () => {
  const site = await import('../src/web/site.js');
  const { status, head } = await site.headForPath('/product/test-only-phone-b');
  assert.equal(status, 200);
  assert.match(head, /<title>TEST ONLY Product B \| findwiseo<\/title>/);
  assert.match(head, /rel="canonical" href="[^"]*\/product\/test-only-phone-b"/);
  const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(head)[1]);
  assert.equal(ld['@type'], 'Product');
  const detail = await productService.getProductBySlug('test-only-phone-b');
  if (detail.offers.some((o) => o.inStock && o.currency === 'INR')) {
    assert.equal(ld.offers.lowPrice, (Math.min(...detail.offers.filter((o) => o.inStock && o.currency === 'INR').map((o) => o.priceCents)) / 100).toFixed(2));
  } else {
    assert.equal(ld.offers, undefined, 'no current offer, no offers block');
  }
  const missing = await site.headForPath('/product/test-only-does-not-exist');
  assert.equal(missing.status, 404);
  assert.match(missing.head, /noindex/);
});

test('the sitemap lists public pages, categories and products with a current price', { skip }, async () => {
  const site = await import('../src/web/site.js');
  const xml = await site.buildSitemap();
  assert.match(xml, /^<\?xml/);
  assert.match(xml, /<loc>[^<]*\/discover<\/loc>/);
  assert.match(xml, /<loc>[^<]*\/product\/test-only-phone-a<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  assert.ok(!xml.includes('/product/test-only-phone-b<'), 'a product with only stale prices is left out');
  assert.match(xml, /<loc>[^<]*\/discover\/test-only-electronics<\/loc>/);
});

test('readiness reports applied migrations and nothing pending', { skip }, async () => {
  const { readiness } = await import('../src/services/health.js');
  const status = await readiness();
  assert.equal(status.ready, true);
  assert.deepEqual(status.migrations.pending, []);
  assert.equal(status.migrations.applied, (await listMigrationFiles()).length);
});

// ---- Google Sign-In, end to end over HTTP with a test double for Google ----

const { once: onceEvent } = await import('node:events');
const cryptoMod = await import('node:crypto');
const googleOauth = await import('../src/services/oauth/google.js');
const { createApp } = await import('../src/app.js');

const gKeys = cryptoMod.generateKeyPairSync('rsa', { modulusLength: 2048 });
const gJwk = { ...gKeys.publicKey.export({ format: 'jwk' }), kid: 'test-kid', alg: 'RS256', use: 'sig' };
let nextClaims = null;
const signToken = (claims) => {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const input = `${enc({ alg: 'RS256', kid: 'test-kid' })}.${enc(claims)}`;
  return `${input}.${cryptoMod.sign('RSA-SHA256', Buffer.from(input), gKeys.privateKey).toString('base64url')}`;
};
googleOauth.setGoogleFetchForTests(async (url, init = {}) => {
  if (String(url) === googleOauth.GOOGLE_JWKS_URL) return new Response(JSON.stringify({ keys: [gJwk] }), { status: 200 });
  if (String(url) === googleOauth.GOOGLE_TOKEN_URL) {
    const form = new URLSearchParams(init.body);
    if (form.get('code') !== 'test-only-auth-code-0001') return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
    return new Response(JSON.stringify({ id_token: signToken(nextClaims), access_token: 'test-only' }), { status: 200 });
  }
  return new Response('', { status: 404 });
});

let gServer;
let gBase;
const startGoogleApp = async () => {
  if (gServer) return;
  gServer = createApp().listen(0, '127.0.0.1');
  await onceEvent(gServer, 'listening');
  gBase = `http://127.0.0.1:${gServer.address().port}`;
};
after(() => gServer && gServer.close());

const setCookie = (res, name) => (res.headers.getSetCookie() || []).find((c) => c.startsWith(`${name}=`));

// Runs the whole browser flow. Returns the final redirect, the session cookie (if any) and /api/auth/me.
async function googleSignIn(claims, { returnTo = '/wishlist', code = 'test-only-auth-code-0001' } = {}) {
  await startGoogleApp();
  const start = await fetch(`${gBase}/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`, { redirect: 'manual' });
  const auth = new URL(start.headers.get('location'));
  const stateCookie = setCookie(start, 'fw_oauth_google').split(';')[0];
  nextClaims = { iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, nonce: auth.searchParams.get('nonce'), ...claims };
  const cb = await fetch(`${gBase}/api/auth/google/callback?code=${code}&state=${encodeURIComponent(auth.searchParams.get('state'))}`, { redirect: 'manual', headers: { Cookie: stateCookie } });
  const session = setCookie(cb, 'fw_session');
  let me = null;
  if (session) me = (await (await fetch(`${gBase}/api/auth/me`, { headers: { Cookie: session.split(';')[0] } })).json()).user;
  return { status: cb.status, location: cb.headers.get('location'), session, me };
}

test('Google sign-up creates a confirmed account with no password and signs in with the existing session cookie', { skip }, async () => {
  const r = await googleSignIn({ sub: 'g-sub-new-1', email: 'New.Person@google-test.invalid', email_verified: true, name: 'TEST ONLY New Person' });
  assert.equal(r.status, 303);
  assert.equal(r.location, '/wishlist');
  assert.match(r.session, /HttpOnly/);
  assert.match(r.session, /SameSite=Strict/, 'the session cookie keeps SameSite=Strict');
  assert.equal(r.me.email, 'new.person@google-test.invalid');
  assert.equal(r.me.emailVerified, true);
  assert.equal(r.me.googleLinked, true);
  assert.equal(r.me.hasPassword, false);
  const [prefs] = await query('SELECT country FROM user_preferences WHERE user_id = ?', [r.me.id]);
  assert.equal(prefs.country, 'IN');
  await assert.rejects(authService.authenticateUser({ email: 'new.person@google-test.invalid', password: 'anything-at-all' }), /Invalid email or password/);
});

test('Google sign-in finds a returning user by Google id, even if their Google email changed', { skip }, async () => {
  const first = await googleSignIn({ sub: 'g-sub-new-1', email: 'new.person@google-test.invalid', email_verified: true });
  const changed = await googleSignIn({ sub: 'g-sub-new-1', email: 'renamed@google-test.invalid', email_verified: true });
  assert.equal(changed.me.id, first.me.id, 'sub, not email, identifies the user');
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM users WHERE email LIKE '%@google-test.invalid'");
  assert.equal(Number(n), 1, 'no duplicate account');
});

test('a confirmed password account is linked to Google and keeps its password', { skip }, async () => {
  const local = await authService.registerUser({ email: 'linked@google-test.invalid', password: 'correct-horse-7', displayName: 'TEST ONLY Linked' });
  await query('UPDATE users SET email_verified_at = NOW() WHERE id = ?', [local.id]);
  const r = await googleSignIn({ sub: 'g-sub-linked', email: 'LINKED@google-test.invalid', email_verified: true });
  assert.equal(r.me.id, local.id);
  assert.equal(r.me.googleLinked, true);
  assert.equal(r.me.hasPassword, true);
  assert.ok(await authService.authenticateUser({ email: 'linked@google-test.invalid', password: 'correct-horse-7' }));
});

test('an UNCONFIRMED password account is linked, its password disabled and its sessions revoked (pre-hijacking)', { skip }, async () => {
  const squatter = await authService.registerUser({ email: 'victim@google-test.invalid', password: 'attacker-pass-1', displayName: 'TEST ONLY Squatter' });
  const versionBefore = await sessionStore.currentVersion(squatter.id);
  const r = await googleSignIn({ sub: 'g-sub-victim', email: 'victim@google-test.invalid', email_verified: true });
  assert.equal(r.me.id, squatter.id);
  assert.equal(r.me.hasPassword, false);
  assert.equal(r.me.emailVerified, true);
  assert.equal(await sessionStore.currentVersion(squatter.id), versionBefore + 1, "the squatter's sessions no longer work");
  await assert.rejects(authService.authenticateUser({ email: 'victim@google-test.invalid', password: 'attacker-pass-1' }), /Invalid email or password/);
});

test('an email Google has not verified is refused and no account is created', { skip }, async () => {
  const r = await googleSignIn({ sub: 'g-sub-unverified', email: 'unverified@google-test.invalid', email_verified: false });
  assert.equal(r.location, '/login?error=google_email_unverified');
  assert.equal(r.session, undefined);
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM users WHERE email = 'unverified@google-test.invalid'");
  assert.equal(Number(n), 0);
});

test('a second Google account can never take over an email already linked to another Google account', { skip }, async () => {
  const r = await googleSignIn({ sub: 'g-sub-intruder', email: 'linked@google-test.invalid', email_verified: true });
  assert.equal(r.location, '/login?error=google_conflict');
  assert.equal(r.session, undefined);
  const [row] = await query("SELECT google_sub FROM users WHERE email = 'linked@google-test.invalid'");
  assert.equal(row.google_sub, 'g-sub-linked');
});

test('a failed code exchange signs nobody in', { skip }, async () => {
  const r = await googleSignIn({ sub: 'g-sub-x', email: 'x@google-test.invalid', email_verified: true }, { code: 'test-only-wrong-code-9' });
  assert.equal(r.location, '/login?error=google_failed');
  assert.equal(r.session, undefined);
});

test('a Google-only account is deleted by typing DELETE within 15 minutes of signing in', { skip }, async () => {
  const r = await googleSignIn({ sub: 'g-sub-delete', email: 'delete-me@google-test.invalid', email_verified: true });
  const sessionCookie = r.session.split(';')[0];
  const { csrfToken } = await (await fetch(`${gBase}/api/csrf`)).json();
  const del = (body) => fetch(`${gBase}/api/account`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken, Cookie: `${sessionCookie}; fw_csrf=${csrfToken}` },
    body: JSON.stringify(body),
  });
  assert.equal((await del({ confirm: 'delete' })).status, 400, 'exact word required');
  assert.equal((await del({ confirm: 'DELETE' })).status, 204);
  assert.equal(await authService.getUserById(r.me.id), null);
});

// ---------- Phase 9: admin panel, support tickets, coupon verification, account status ----------

const adminService = await import('../src/services/admin/adminService.js');
const adminAuth = await import('../src/services/admin/adminAuth.js');

let aServer;
let aBase;
const ADMIN_PW = 'test-only-admin-password-9';

async function adminClient(email, password = ADMIN_PW) {
  const c = await fetch(`${aBase}/api/csrf`);
  const csrfCookie = c.headers.getSetCookie().find((x) => x.startsWith('fw_csrf=')).split(';')[0];
  const token = (await c.json()).csrfToken;
  const login = await fetch(`${aBase}/api/admin/auth/login`, {
    method: 'POST', headers: { Cookie: csrfCookie, 'X-CSRF-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = login.headers.getSetCookie().find((x) => x.startsWith(`${adminAuth.ADMIN_COOKIE}=`));
  const cookie = `${csrfCookie}; ${setCookie ? setCookie.split(';')[0] : ''}`;
  const call = (method, path, body) => fetch(`${aBase}/api/admin${path}`, {
    method, headers: { Cookie: cookie, 'X-CSRF-Token': token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  return { login, setCookie, call, csrfCookie, token };
}

test('admin: start a server for the admin API checks', { skip }, async () => {
  aServer = createApp().listen(0, '127.0.0.1');
  await new Promise((r) => aServer.once('listening', r));
  aBase = `http://127.0.0.1:${aServer.address().port}`;
});

test('admin: migration 009 adds its tables and keeps existing rows unchanged in meaning', { skip }, async () => {
  for (const t of ['admin_users', 'admin_audit_log', 'support_tickets', 'support_ticket_notes']) {
    assert.equal((await query('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [t]))[0].n, 1, t);
  }
  const [userDefault] = await query("SELECT column_default AS d FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'status'");
  assert.equal(userDefault.d, 'active');
  const [couponDefault] = await query("SELECT column_default AS d FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'coupons' AND column_name = 'verification_status'");
  assert.equal(couponDefault.d, 'unverified');
});

test('admin: the first super admin is created with a bcrypt hash and an audit row; signing in sets a strict cookie scoped to /api/admin', { skip }, async () => {
  const id = await withTransaction(({ query: q }) => adminService.createAdmin({ email: 'root@integration-test.invalid', displayName: 'TEST ONLY Root', role: 'super_admin', password: ADMIN_PW }, null, q));
  const [row] = await query('SELECT password_hash FROM admin_users WHERE id = ?', [id]);
  assert.match(row.password_hash, /^\$2[aby]\$12\$/);
  assert.ok(!row.password_hash.includes(ADMIN_PW));
  const { login, setCookie, call } = await adminClient('root@integration-test.invalid');
  assert.equal(login.status, 200);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Path=\/api\/admin/);
  assert.equal((await (await call('GET', '/auth/me')).json()).admin.role, 'super_admin');
  const audit = await query("SELECT action FROM admin_audit_log WHERE admin_id = ? ORDER BY id", [id]);
  assert.deepEqual(audit.map((a) => a.action), ['admin.login']);
  assert.deepEqual((await query("SELECT action FROM admin_audit_log WHERE action = 'admin.create' AND target_id = ?", [String(id)])).map((a) => a.action), ['admin.create']);
});

test('admin: privilege guards — no self-change, and the last active super admin cannot be demoted or deactivated', { skip }, async () => {
  const root = await adminClient('root@integration-test.invalid');
  const created = await root.call('POST', '/admins', { email: 'support9@integration-test.invalid', displayName: 'TEST ONLY Support', role: 'support_agent', password: ADMIN_PW });
  assert.equal(created.status, 201);
  const rootId = (await (await root.call('GET', '/auth/me')).json()).admin.id;
  assert.equal((await root.call('PATCH', `/admins/${rootId}`, { role: 'analyst' })).status, 403, 'own role');

  const second = await root.call('POST', '/admins', { email: 'root2@integration-test.invalid', displayName: 'TEST ONLY Root 2', role: 'super_admin', password: ADMIN_PW });
  const secondId = (await second.json()).id;
  const root2 = await adminClient('root2@integration-test.invalid');
  // Two super admins: demoting one is allowed, and signs that admin out at once.
  assert.equal((await root.call('PATCH', `/admins/${secondId}`, { role: 'analyst' })).status, 200);
  assert.equal((await root2.call('GET', '/auth/me')).status, 401, 'session version raised');
  // Now root is the last super admin: another super admin would be needed to demote it, and none exists.
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM admin_users WHERE role = 'super_admin' AND is_active = 1 AND email LIKE '%@integration-test.invalid'");
  assert.equal(Number(n), 1);
  await assert.rejects(adminService.updateAdmin(rootId, { isActive: false }, { id: secondId, ipHash: null }), /at least one active super admin/);
});

test('contact form: a message becomes a support ticket with its topic, plus one inbox email, and returns a reference', { skip }, async () => {
  const c = await fetch(`${aBase}/api/csrf`);
  const cookie = c.headers.getSetCookie().find((x) => x.startsWith('fw_csrf=')).split(';')[0];
  const token = (await c.json()).csrfToken;
  const res = await fetch(`${aBase}/api/contact`, {
    method: 'POST', headers: { Cookie: cookie, 'X-CSRF-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'TEST ONLY Person', email: 'person9@integration-test.invalid', topic: 'grievance', message: 'TEST ONLY grievance about a listing' }),
  });
  assert.equal(res.status, 202);
  const { reference } = await res.json();
  const [ticket] = await query('SELECT topic, status, email FROM support_tickets WHERE id = ?', [reference]);
  assert.deepEqual({ ...ticket }, { topic: 'grievance', status: 'open', email: 'person9@integration-test.invalid' });
  const mail = await query("SELECT subject FROM notification_outbox WHERE channel = 'contact-form' AND subject LIKE ?", [`[#${reference}]%`]);
  assert.equal(mail.length, 1);
  assert.match(mail[0].subject, /Grievance: contact from TEST ONLY Person/);
});

test('admin: a support agent works a ticket (status, note); every change is audited; an analyst cannot see tickets', { skip }, async () => {
  const [{ id }] = await query("SELECT id FROM support_tickets WHERE email = 'person9@integration-test.invalid'");
  const support = await adminClient('support9@integration-test.invalid');
  const list = await (await support.call('GET', '/tickets?topic=grievance')).json();
  assert.ok(list.items.some((t) => t.id === Number(id)));
  assert.equal((await support.call('PATCH', `/tickets/${id}`, { status: 'in_progress' })).status, 200);
  const noted = await (await support.call('POST', `/tickets/${id}/notes`, { note: 'TEST ONLY called the retailer' })).json();
  assert.equal(noted.notes.length, 1);
  const resolved = await (await support.call('PATCH', `/tickets/${id}`, { status: 'resolved' })).json();
  assert.ok(resolved.resolvedAt);
  const actions = (await query("SELECT action FROM admin_audit_log WHERE target_type = 'ticket' AND target_id = ? ORDER BY id", [String(id)])).map((r) => r.action);
  assert.deepEqual(actions, ['ticket.update', 'ticket.note', 'ticket.update']);
  assert.equal((await support.call('PATCH', '/coupons/1', { verificationStatus: 'verified' })).status, 403);
  const analyst = await adminClient('root2@integration-test.invalid'); // demoted to analyst above
  assert.equal((await analyst.call('GET', '/tickets')).status, 403);
});

test('coupons: verified is shown publicly; rejected is hidden and survives a sync; a changed network coupon loses "verified"', { skip }, async () => {
  await query("INSERT INTO retailers (slug, name, website_url) VALUES ('test-only-coupon-shop', 'TEST ONLY Coupon Shop', 'https://coupon-shop.invalid')");
  const retailerId = (await query("SELECT id FROM retailers WHERE slug = 'test-only-coupon-shop'"))[0].id;
  const add = (ext, code) => query(
    `INSERT INTO coupons (retailer_id, code, description, discount_text, is_active, source, external_id, last_synced_at)
     VALUES (?, ?, ?, 'TEST ONLY 10%', 1, 'cuelinks', ?, NOW())`, [retailerId, code, `TEST ONLY coupon ${ext}`, ext]);
  const a = (await add('t9-a', 'SAVE10')).insertId;
  const b = (await add('t9-b', 'SAVE20')).insertId;
  const root = await adminClient('root@integration-test.invalid');
  assert.equal((await root.call('PATCH', `/coupons/${a}`, { verificationStatus: 'verified' })).status, 200);
  assert.equal((await root.call('PATCH', `/coupons/${b}`, { verificationStatus: 'rejected' })).status, 200);

  let publicList = await userData.listActiveCoupons();
  assert.equal(publicList.find((c) => c.id === Number(a)).verified, true);
  assert.equal(publicList.find((c) => c.id === Number(b)), undefined, 'rejected coupons are hidden');

  // Same upsert the Cuelinks sync uses: unchanged content keeps "verified"; a new code resets it; rejected stays rejected.
  const upsert = (ext, code) => query(
    `INSERT INTO coupons (retailer_id, code, description, discount_text, starts_at, expires_at, is_active, source, external_id, offer_type, tracking_url, last_synced_at)
     VALUES (?, ?, ?, 'TEST ONLY 10%', NULL, NULL, 1, 'cuelinks', ?, NULL, NULL, NOW()) AS new
     ON DUPLICATE KEY UPDATE
       verification_status = IF(coupons.verification_status = 'verified'
         AND NOT (coupons.code <=> new.code AND coupons.description <=> new.description
                  AND coupons.starts_at <=> new.starts_at AND coupons.expires_at <=> new.expires_at),
         'unverified', coupons.verification_status),
       code = new.code, description = new.description, is_active = 1, last_synced_at = new.last_synced_at`,
    [retailerId, code, `TEST ONLY coupon ${ext}`, ext]);
  await upsert('t9-a', 'SAVE10');
  assert.equal((await query('SELECT verification_status AS v FROM coupons WHERE id = ?', [a]))[0].v, 'verified');
  await upsert('t9-a', 'SAVE15');
  assert.equal((await query('SELECT verification_status AS v FROM coupons WHERE id = ?', [a]))[0].v, 'unverified');
  await upsert('t9-b', 'SAVE25');
  assert.equal((await query('SELECT verification_status AS v FROM coupons WHERE id = ?', [b]))[0].v, 'rejected');
  publicList = await userData.listActiveCoupons();
  assert.equal(publicList.find((c) => c.id === Number(b)), undefined);
  assert.ok(fs.readFileSync(path.join(serverRoot, 'src/services/affiliate/cuelinksSync.js'), 'utf8').includes("'unverified', coupons.verification_status)"),
    'the sync upsert uses the same verification rule as this test');
});

test('accounts: suspending signs the user out everywhere and blocks password sign-in; reactivating restores sign-in', { skip }, async () => {
  const user = await authService.registerUser({ email: 'suspend9@integration-test.invalid', password: 'correct-horse-9', displayName: 'TEST ONLY Suspend' });
  assert.equal(await sessionStore.currentVersion(user.id), 0);
  const root = await adminClient('root@integration-test.invalid');
  assert.equal((await (await root.call('PATCH', `/users/${user.id}/status`, { status: 'suspended' })).json()).status, 'suspended');
  assert.equal(await sessionStore.currentVersion(user.id), null, 'every session refused');
  await assert.rejects(authService.authenticateUser({ email: 'suspend9@integration-test.invalid', password: 'correct-horse-9' }), (e) => e.status === 403);
  await assert.rejects(authService.authenticateUser({ email: 'suspend9@integration-test.invalid', password: 'wrong-password-1' }), (e) => e.status === 401, 'wrong password still says invalid');
  await root.call('PATCH', `/users/${user.id}/status`, { status: 'active' });
  assert.equal((await authService.authenticateUser({ email: 'suspend9@integration-test.invalid', password: 'correct-horse-9' })).id, user.id);
  assert.equal(await sessionStore.currentVersion(user.id), 1, 'old sessions stay invalid after reactivation');
  const audit = (await query("SELECT action FROM admin_audit_log WHERE target_type = 'user' AND target_id = ? ORDER BY id", [String(user.id)])).map((r) => r.action);
  assert.deepEqual(audit, ['user.suspend', 'user.reactivate']);
});

test('admin: the dashboard reports database counts only', { skip }, async () => {
  const root = await adminClient('root@integration-test.invalid');
  const d = await (await root.call('GET', '/dashboard')).json();
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM users');
  assert.equal(d.users.total, Number(n));
  assert.ok(d.support.open >= 0);
  const integrations = await (await root.call('GET', '/integrations')).json();
  assert.equal(JSON.stringify(integrations).includes(process.env.CUELINKS_API_KEY || 'no-key-set-here'), false);
  aServer.close();
});
