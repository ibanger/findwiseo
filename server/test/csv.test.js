import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, csvToRecords } from '../src/importers/csv.js';

test('parses a simple CSV with LF line endings', () => {
  assert.deepEqual(parseCsv('a,b\n1,2\n'), [['a', 'b'], ['1', '2']]);
});

test('handles CRLF line endings', () => {
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
});

test('keeps commas and line breaks inside quoted fields', () => {
  assert.deepEqual(parseCsv('name,desc\n"Phone, 128GB","line one\nline two"\n'), [
    ['name', 'desc'],
    ['Phone, 128GB', 'line one\nline two'],
  ]);
});

test('unescapes doubled quotes', () => {
  assert.deepEqual(parseCsv('a\n"say ""hi"""\n'), [['a'], ['say "hi"']]);
});

test('strips a UTF-8 byte order mark', () => {
  assert.deepEqual(parseCsv('﻿a,b\n1,2'), [['a', 'b'], ['1', '2']]);
});

test('drops blank lines', () => {
  assert.deepEqual(parseCsv('a\n\n1\n\n2\n'), [['a'], ['1'], ['2']]);
});

test('throws on an unterminated quoted field', () => {
  assert.throws(() => parseCsv('a\n"open'), /unterminated/);
});

test('csvToRecords lower-cases headers and trims values', () => {
  const { headers, records } = csvToRecords('Product_Slug , Price\n apple-phone , 999 \n');
  assert.deepEqual(headers, ['product_slug', 'price']);
  assert.deepEqual(records, [{ line: 2, values: { product_slug: 'apple-phone', price: '999' } }]);
});

test('csvToRecords returns empty results for an empty file', () => {
  assert.deepEqual(csvToRecords(''), { headers: [], records: [] });
});

test('missing cells become empty strings', () => {
  const { records } = csvToRecords('a,b,c\n1,2\n');
  assert.deepEqual(records[0].values, { a: '1', b: '2', c: '' });
});
