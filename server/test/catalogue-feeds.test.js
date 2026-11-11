// Phase 2: GTIN rules and the authorised-feed pipeline. No database and no network:
// downloads use a local test double for fetch that serves TEST-ONLY rows on the reserved .invalid domain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { normaliseGtin, validateCatalogueRecords } from '../src/importers/catalogueRules.js';
import { csvToRecords } from '../src/importers/csv.js';
import { parseFeedConfig, resolveFeedUrl, prepareFeed, feedHost } from '../src/feeds/feedConfig.js';
import { slugify, normaliseLocalisedPrice, mapFeedRecords, downloadFeed } from '../src/feeds/csvFeed.js';
import { validateFeedRecords, syncFeed } from '../src/feeds/syncFeed.js';
import { productSearchSchema } from '../src/validation/schemas.js';

const HEADER = 'product_slug,product_name,retailer_slug,retailer_name,retailer_website_url,product_url,price,currency,in_stock,gtin';
const row = (slug, gtin, price = '100') =>
  `${slug},TEST ONLY ${slug},test-only-shop,TEST ONLY Shop,https://test-only-shop.invalid,https://test-only-shop.invalid/${slug},${price},INR,true,${gtin}`;

// A feed shaped like a typical network export: its own header names, localised prices, one retailer per feed.
const FEED_CSV = [
  'Item ID,Title,EAN,Link,Sale Price,Availability',
  'A-1,TEST ONLY Kettle,4006381333931,https://test-only-shop.invalid/a1,"₹1,299.00",in stock',
  'A-2,TEST ONLY Toaster,,https://test-only-shop.invalid/a2,INR 2499,out of stock',
].join('\n');

const FEED = parseFeedConfig({
  feeds: [{
    name: 'test-only-feed',
    format: 'csv',
    url: 'https://feeds.test-only.invalid/catalogue.csv?token=${TEST_ONLY_FEED_TOKEN}',
    columns: { product_name: 'Title', gtin: 'EAN', product_url: 'Link', price: 'Sale Price', in_stock: 'Availability' },
    constants: {
      retailer_slug: 'test-only-shop',
      retailer_name: 'TEST ONLY Shop',
      retailer_website_url: 'https://test-only-shop.invalid/',
      currency: 'INR',
    },
    productSlug: { from: 'Item ID', prefix: 'test-only-shop' },
    priceFormat: 'localised',
  }],
}).feeds[0];

// Test double for fetch: serves the given body from a ReadableStream, like a real response.
function fetchServing(body, { status = 200, headers = {} } = {}) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push({ url, options });
    const bytes = typeof body === 'string' ? Buffer.from(body) : body;
    return new Response(new Blob([bytes]).stream(), { status, headers });
  };
  impl.calls = calls;
  return impl;
}

test('normaliseGtin accepts valid EAN-13, UPC-12 and GTIN-8 and pads to 14 digits', () => {
  assert.equal(normaliseGtin('4006381333931'), '04006381333931');
  assert.equal(normaliseGtin('036000291452'), '00036000291452');
  assert.equal(normaliseGtin('96385074'), '00000096385074');
  assert.equal(normaliseGtin('400-6381 333931'), '04006381333931', 'spaces and hyphens are ignored');
});

test('normaliseGtin rejects a wrong check digit, wrong lengths, letters and all zeros', () => {
  for (const bad of ['4006381333932', '12345', '40063813339310000', 'ABCDEFGHIJKLM', '0000000000000', '', null]) {
    assert.equal(normaliseGtin(bad), null, `"${bad}" must be rejected`);
  }
});

test('the importer stores a valid GTIN and rejects an invalid one with a line number', () => {
  const ok = validateCatalogueRecords(csvToRecords(`${HEADER}\n${row('test-only-a', '4006381333931')}`));
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.rows[0].gtin, '04006381333931');

  const bad = validateCatalogueRecords(csvToRecords(`${HEADER}\n${row('test-only-a', '4006381333932')}`));
  assert.equal(bad.errors[0].field, 'gtin');
  assert.equal(bad.errors[0].line, 2);
});

test('one GTIN on two different product slugs in a file is rejected', () => {
  const result = validateCatalogueRecords(csvToRecords(`${HEADER}\n${row('test-only-a', '4006381333931')}\n${row('test-only-b', '4006381333931')}`));
  assert.equal(result.rows.length, 0);
  assert.match(result.errors[0].message, /same GTIN/);
});

test('slugify produces importer-safe slugs', () => {
  assert.equal(slugify('A-1'), 'a-1');
  assert.equal(slugify('  Café Crème / 250g  '), 'cafe-creme-250g');
  assert.equal(slugify('***'), '');
});

test('localised prices are normalised only when the format is unambiguous', () => {
  assert.equal(normaliseLocalisedPrice('₹1,299.00'), '1299.00');
  assert.equal(normaliseLocalisedPrice('INR 2499'), '2499');
  assert.equal(normaliseLocalisedPrice('Rs. 1,23,456.50'), '123456.50');
  assert.equal(normaliseLocalisedPrice('1299 INR'), '1299');
  // Not recognised: returned unchanged so the importer's strict price rule rejects it.
  assert.equal(normaliseLocalisedPrice('1.299,00'), '1.299,00');
  assert.equal(normaliseLocalisedPrice('from 999'), 'from 999');
});

test('feed configuration requires every required catalogue column to be mapped', () => {
  assert.throws(
    () => parseFeedConfig({ feeds: [{ name: 'x', format: 'csv', url: 'https://x.invalid/f.csv', columns: { product_name: 'Title' } }] }),
    /Required column "price" is not mapped/,
  );
  assert.throws(
    () => parseFeedConfig({ feeds: [{ ...FEED, columns: { ...FEED.columns, unknown_column: 'X' } }] }),
    /Must be one of/,
  );
});

test('feed URLs take secrets from the environment, and an unresolved or non-https URL is not run', () => {
  assert.deepEqual(resolveFeedUrl('https://h.invalid/f?t=${TOKEN}', {}), { missing: ['TOKEN'] });
  assert.equal(resolveFeedUrl('https://h.invalid/f?t=${TOKEN}', { TOKEN: 'a b&c' }).url, 'https://h.invalid/f?t=a%20b%26c');

  assert.match(prepareFeed(FEED, {}).reason, /TEST_ONLY_FEED_TOKEN/);
  assert.equal(prepareFeed({ ...FEED, url: 'http://h.invalid/f.csv' }, {}).reason, 'url must use https');
  assert.equal(prepareFeed({ ...FEED, enabled: false }, {}).reason, 'disabled in configuration');

  const ready = prepareFeed(FEED, { TEST_ONLY_FEED_TOKEN: 'value-never-printed' });
  assert.equal(ready.ready, true);
  assert.equal(ready.host, 'feeds.test-only.invalid');
  assert.equal(feedHost(ready.url), 'feeds.test-only.invalid', 'logs show the host only');
});

test('feed rows are mapped onto catalogue columns and pass the catalogue rules', () => {
  const mapped = mapFeedRecords(csvToRecords(FEED_CSV), FEED);
  assert.deepEqual(mapped.problems, []);
  const first = mapped.records[0].values;
  assert.equal(first.product_slug, 'test-only-shop-a-1');
  assert.equal(first.price, '1299.00');
  assert.equal(first.retailer_slug, 'test-only-shop');

  const result = validateFeedRecords(mapped, FEED);
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].priceCents, 129900);
  assert.equal(result.rows[0].gtin, '04006381333931');
  assert.equal(result.rows[1].inStock, false);
});

test('a feed missing a mapped column is reported, not guessed', () => {
  const mapped = mapFeedRecords(csvToRecords('Item ID,Title\nA-1,TEST ONLY Kettle'), FEED);
  assert.ok(mapped.problems.some((p) => p.includes('"sale price"')));
});

test('reject-feed mode stops on one bad row; skip-rows mode drops it and keeps the rest', () => {
  const csv = `${FEED_CSV}\nA-3,TEST ONLY Bad,,https://test-only-shop.invalid/a3,free,in stock`;
  const mapped = mapFeedRecords(csvToRecords(csv), FEED);

  const strict = validateFeedRecords(mapped, FEED);
  assert.equal(strict.rows.length, 0);
  assert.equal(strict.errors[0].field, 'price');

  const lenient = validateFeedRecords(mapped, { ...FEED, onInvalidRows: 'skip-rows' });
  assert.deepEqual(lenient.errors, []);
  assert.equal(lenient.rows.length, 2);
  assert.equal(lenient.skipped, 1);
});

test('downloads enforce the byte limit and decompress gzip by content', async () => {
  await assert.rejects(
    downloadFeed({ url: 'https://feeds.test-only.invalid/f.csv', maxBytes: 10, timeoutMs: 5000 }, fetchServing(FEED_CSV)),
    /exceeded the 10-byte limit/,
  );
  const gz = zlib.gzipSync(Buffer.from(FEED_CSV));
  const text = await downloadFeed({ url: 'https://feeds.test-only.invalid/f.csv', maxBytes: 1_000_000, timeoutMs: 5000 }, fetchServing(gz));
  assert.equal(text, FEED_CSV);
  await assert.rejects(
    downloadFeed({ url: 'https://feeds.test-only.invalid/f.csv', maxBytes: 1000, timeoutMs: 5000 }, fetchServing('nope', { status: 403 })),
    /HTTP 403/,
  );
});

test('a dry-run sync validates the whole feed and writes nothing', async () => {
  const prepared = prepareFeed(FEED, { TEST_ONLY_FEED_TOKEN: 't' });
  const fetchImpl = fetchServing(FEED_CSV);
  const summary = await syncFeed(FEED, prepared, {
    commit: false,
    fetchImpl,
    environment: { FINDWISEO_ALLOW_TEST_FIXTURES: '1', DB_NAME: 'findwiseo_test', NODE_ENV: 'test' },
  });
  assert.equal(summary.status, 'ok');
  assert.equal(summary.rowsRead, 2);
  assert.equal(summary.rowsValid, 2);
  assert.equal(summary.runId, undefined, 'a dry run records no import run');
  assert.equal(fetchImpl.calls.length, 1);
});

test('test-only rows from a feed are refused outside an opted-in _test database', async () => {
  const prepared = prepareFeed(FEED, { TEST_ONLY_FEED_TOKEN: 't' });
  const summary = await syncFeed(FEED, prepared, { commit: false, fetchImpl: fetchServing(FEED_CSV), environment: { DB_NAME: 'findwiseo' } });
  assert.equal(summary.status, 'rejected');
  assert.match(summary.errors[0].message, /test-only/);
});

test('search accepts an in-stock filter', () => {
  assert.equal(productSearchSchema.parse({ inStock: 'true' }).inStock, true);
  assert.equal(productSearchSchema.parse({ inStock: '0' }).inStock, false);
  assert.equal(productSearchSchema.safeParse({ inStock: 'yes please' }).success, false);
});
