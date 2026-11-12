import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFulltextQuery, searchTokens, INNODB_DEFAULT_STOPWORDS } from '../src/utils/search.js';
import { suggestSchema, productSearchSchema } from '../src/validation/schemas.js';
import { validateCatalogueRecords } from '../src/importers/catalogueRules.js';
import { csvToRecords } from '../src/importers/csv.js';

test('every remaining word is required with prefix matching', () => {
  assert.equal(buildFulltextQuery('Kettle steel'), '+kettle* +steel*');
});

test('stopwords and words under 3 characters are left out, because MySQL would match nothing', () => {
  assert.equal(buildFulltextQuery('the best kettle for tea'), '+best* +kettle* +tea*');
  assert.equal(buildFulltextQuery('a TV in 4K'), null, 'nothing indexable: the service falls back to LIKE');
  assert.ok(INNODB_DEFAULT_STOPWORDS.has('the'));
});

test('boolean operators in user input can never reach MySQL', () => {
  assert.equal(buildFulltextQuery('+kettle -steel "phone" (case) ~x* @3 <a> drop'), '+kettle* +steel* +phone* +case* +drop*');
  assert.deepEqual(searchTokens('WH-1000XM5 café'), ['wh', '1000xm5', 'café']);
});

test('repeated words count once and very long queries are capped', () => {
  assert.equal(buildFulltextQuery('kettle kettle KETTLE'), '+kettle*');
  const many = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
  assert.equal(buildFulltextQuery(many).split(' ').length, 8);
});

test('suggest and retailer filters are validated', () => {
  assert.equal(suggestSchema.safeParse({ q: '' }).success, false);
  assert.equal(suggestSchema.safeParse({ q: 'x'.repeat(101) }).success, false);
  assert.equal(productSearchSchema.parse({ retailer: 'shop-one' }).retailer, 'shop-one');
});

const HEADER = 'product_slug,product_name,retailer_slug,retailer_name,retailer_website_url,product_url,price,currency,in_stock,category_slug,category_name,parent_category_slug,parent_category_name';
const line = (cat, parent, parentName = 'Parent') =>
  `test-only-p,TEST ONLY P,test-only-shop,TEST ONLY Shop,https://test-only-shop.invalid,https://test-only-shop.invalid/p,10,INR,true,${cat},Cat,${parent},${parent ? parentName : ''}`;

test('a parent category needs both columns and a category of its own, and cannot be itself', () => {
  assert.deepEqual(validateCatalogueRecords(csvToRecords(`${HEADER}\n${line('audio', 'electronics')}`)).errors, []);
  const self = validateCatalogueRecords(csvToRecords(`${HEADER}\n${line('audio', 'audio')}`));
  assert.match(self.errors[0].message, /own parent/);
  const noCat = validateCatalogueRecords(csvToRecords(`${HEADER}\n${line('', 'electronics')}`));
  assert.ok(noCat.errors.some((e) => /needs category_slug/.test(e.message)));
});
