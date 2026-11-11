import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSlug,
  parsePriceToMinorUnits,
  parseHttpUrl,
  parseBoolean,
  parseSpecs,
  validateCatalogueRecords,
  REQUIRED_COLUMNS,
} from '../src/importers/catalogueRules.js';
import { csvToRecords } from '../src/importers/csv.js';

const HEADER = 'product_slug,product_name,brand,category_slug,category_name,retailer_slug,retailer_name,retailer_website_url,product_url,price,currency,in_stock,image_url,description,specs_json';

function fileWith(...lines) {
  return csvToRecords([HEADER, ...lines].join('\n'));
}

const VALID_LINE = 'phone-x,Phone X,ExampleBrand,phones,Phones,shop-one,Shop One,https://shop-one.example,https://shop-one.example/p/phone-x,49999,INR,true,,A phone,"{""ram"":""8GB""}"';

test('isSlug accepts lowercase words with hyphens and rejects everything else', () => {
  assert.equal(isSlug('phone-x-128'), true);
  assert.equal(isSlug('Phone'), false);
  assert.equal(isSlug('phone--x'), false);
  assert.equal(isSlug('-phone'), false);
  assert.equal(isSlug('phone x'), false);
  assert.equal(isSlug(''), false);
});

test('parsePriceToMinorUnits converts rupees to paise using integer arithmetic', () => {
  assert.equal(parsePriceToMinorUnits('1299'), 129900);
  assert.equal(parsePriceToMinorUnits('1299.5'), 129950);
  assert.equal(parsePriceToMinorUnits('1299.50'), 129950);
  assert.equal(parsePriceToMinorUnits('0.01'), 1);
});

test('parsePriceToMinorUnits rejects invalid and out-of-range prices', () => {
  for (const bad of ['0', '-5', '1.234', 'abc', '', '1,299', '1e3', '100000000']) {
    assert.equal(parsePriceToMinorUnits(bad), null, `expected ${bad} to be rejected`);
  }
});

test('parseHttpUrl accepts http and https only', () => {
  assert.equal(parseHttpUrl('https://shop.example/p/1'), 'https://shop.example/p/1');
  assert.equal(parseHttpUrl('http://shop.example'), 'http://shop.example/');
  assert.equal(parseHttpUrl('javascript:alert(1)'), null);
  assert.equal(parseHttpUrl('ftp://shop.example/file'), null);
  assert.equal(parseHttpUrl('not a url'), null);
  assert.equal(parseHttpUrl('https://localhost/'), null);
  assert.equal(parseHttpUrl('https://user:pass@shop.example/'), null);
  assert.equal(parseHttpUrl(''), null);
});

test('parseBoolean accepts common yes/no spellings only', () => {
  assert.equal(parseBoolean('TRUE'), true);
  assert.equal(parseBoolean('yes'), true);
  assert.equal(parseBoolean('0'), false);
  assert.equal(parseBoolean('out of stock'), false);
  assert.equal(parseBoolean('maybe'), null);
});

test('parseSpecs accepts an object, empty input, and rejects arrays and bad JSON', () => {
  assert.deepEqual(parseSpecs('{"ram":"8GB"}'), { ok: true, value: { ram: '8GB' } });
  assert.deepEqual(parseSpecs(''), { ok: true, value: null });
  assert.equal(parseSpecs('[1,2]').ok, false);
  assert.equal(parseSpecs('{bad').ok, false);
});

test('a valid row is normalised: price in paise, currency upper-cased, URLs parsed', () => {
  const result = validateCatalogueRecords(fileWith(VALID_LINE));
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 1);
  const row = result.rows[0];
  assert.equal(row.priceCents, 4999900);
  assert.equal(row.currency, 'INR');
  assert.equal(row.inStock, true);
  assert.equal(row.specs.ram, '8GB');
  assert.equal(row.line, 2);
});

test('missing required columns stop validation before any row is read', () => {
  const headerWithoutPrice = csvToRecords('product_slug,product_name\nphone-x,Phone X');
  const result = validateCatalogueRecords(headerWithoutPrice);
  assert.equal(result.rows.length, 0);
  assert.match(result.errors[0].message, /Missing required columns/);
  for (const column of REQUIRED_COLUMNS.filter((c) => c !== 'product_slug' && c !== 'product_name')) {
    assert.ok(result.errors[0].message.includes(column));
  }
});

test('a file with a header and no rows is rejected', () => {
  const result = validateCatalogueRecords(fileWith());
  assert.equal(result.rows.length, 0);
  assert.match(result.errors[0].message, /no data rows/);
});

test('every row error is reported with its line number', () => {
  const bad = [
    'Phone X,Phone X,,,,shop-one,Shop One,https://shop-one.example,https://shop-one.example/p,49999,INR,true,,,',
    'phone-y,Phone Y,,,,shop-one,Shop One,https://shop-one.example,javascript:void(0),49999,INR,true,,,',
    'phone-z,Phone Z,,,,shop-one,Shop One,https://shop-one.example,https://shop-one.example/p,free,INR,true,,,',
    'phone-w,Phone W,,,,shop-one,Shop One,https://shop-one.example,https://shop-one.example/p,1000,BTC,true,,,',
    'phone-v,Phone V,,,,shop-one,Shop One,https://shop-one.example,https://shop-one.example/p,1000,INR,maybe,,,',
  ];
  const result = validateCatalogueRecords(fileWith(...bad));
  assert.equal(result.rows.length, 0, 'no rows are written when any row fails');
  // Line 2 has a product_slug with spaces. Lines 3 to 6 each break one other field.
  const fields = result.errors.map((e) => `${e.line}:${e.field}`);
  assert.deepEqual(fields, ['2:product_slug', '3:product_url', '4:price', '5:currency', '6:in_stock']);
});

test('duplicate product and retailer pairs are rejected', () => {
  const result = validateCatalogueRecords(fileWith(VALID_LINE, VALID_LINE));
  assert.ok(result.errors.some((e) => e.line === 3 && /Duplicate offer/.test(e.message)));
});

test('the same retailer slug with a different name is rejected', () => {
  const other = 'other-phone,Other,,,,shop-one,Different Name,https://shop-one.example,https://shop-one.example/q,1000,INR,true,,,';
  const result = validateCatalogueRecords(fileWith(VALID_LINE, other));
  assert.ok(result.errors.some((e) => e.line === 3 && /different name or website/.test(e.message)));
});

test('the same product slug with a different name is rejected', () => {
  const other = 'phone-x,Phone X Pro,,,,shop-two,Shop Two,https://shop-two.example,https://shop-two.example/p,1000,INR,true,,,';
  const result = validateCatalogueRecords(fileWith(VALID_LINE, other));
  assert.ok(result.errors.some((e) => /different attributes/.test(e.message)));
});

test('a category slug without a category name is rejected', () => {
  const line = 'phone-x,Phone X,,phones,,shop-one,Shop One,https://shop-one.example,https://shop-one.example/p,1000,INR,true,,,';
  const result = validateCatalogueRecords(fileWith(line));
  assert.ok(result.errors.some((e) => /given together/.test(e.message)));
});

test('unknown columns produce a warning and do not block the import', () => {
  const csv = `${HEADER},mystery\n${VALID_LINE},x`;
  const result = validateCatalogueRecords(csvToRecords(csv));
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 1);
  assert.match(result.warnings[0].message, /mystery/);
});

test('currency is limited to the allowed list', () => {
  const line = 'phone-x,Phone X,,,,shop-one,Shop One,https://shop-one.example,https://shop-one.example/p,1000,rs,true,,,';
  const result = validateCatalogueRecords(fileWith(line));
  assert.ok(result.errors.some((e) => e.field === 'currency'));
});

test('the same product on two lines with a different category is rejected', () => {
  const second = 'phone-x,Phone X,ExampleBrand,gadgets,Gadgets,shop-two,Shop Two,https://shop-two.example,https://shop-two.example/p,48999,INR,true,,A phone,"{""ram"":""8GB""}"';
  const result = validateCatalogueRecords(fileWith(VALID_LINE, second));
  assert.ok(result.errors.some((e) => e.line === 3 && /different attributes/.test(e.message)));
});

test('the same product on two lines with a different description is rejected', () => {
  const second = 'phone-x,Phone X,ExampleBrand,phones,Phones,shop-two,Shop Two,https://shop-two.example,https://shop-two.example/p,48999,INR,true,,Another text,"{""ram"":""8GB""}"';
  const result = validateCatalogueRecords(fileWith(VALID_LINE, second));
  assert.ok(result.errors.some((e) => /different attributes/.test(e.message)));
});

test('the same product on two lines with identical attributes and different retailers is accepted', () => {
  const second = 'phone-x,Phone X,ExampleBrand,phones,Phones,shop-two,Shop Two,https://shop-two.example,https://shop-two.example/p,48999,INR,true,,A phone,"{""ram"":""8GB""}"';
  const result = validateCatalogueRecords(fileWith(VALID_LINE, second));
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 2);
});
