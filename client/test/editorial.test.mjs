import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EDITORIAL_COLLECTIONS, activeCollections, collectionQuery } from '../src/lib/editorial.js';

const list = [
  { id: 'a', kind: 'collection', title: 'A', query: { category: 'kettles' } },
  { id: 'b', kind: 'seasonal', title: 'B', query: { q: 'winter' }, from: '2026-12-01', until: '2027-01-15' },
  { id: 'c', kind: 'collection', title: 'No query', query: {} },
  { id: 'd', kind: 'seasonal', title: 'Bad date', query: { q: 'x' }, from: '1 Dec' },
];

test('the shipped list names no products, prices or discounts', () => {
  for (const c of EDITORIAL_COLLECTIONS) {
    assert.deepEqual(Object.keys(c).filter((k) => !['id', 'kind', 'title', 'dek', 'query', 'from', 'until'].includes(k)), []);
  }
});

test('collections need a catalogue query; malformed entries are dropped', () => {
  assert.deepEqual(activeCollections(list, 'collection').map((c) => c.id), ['a']);
  assert.deepEqual(activeCollections(null, 'collection'), []);
});

test('seasonal edits are live only inside their date window (inclusive)', () => {
  assert.deepEqual(activeCollections(list, 'seasonal', new Date('2026-11-30T12:00:00Z')), []);
  assert.deepEqual(activeCollections(list, 'seasonal', new Date('2026-12-01T00:00:00Z')).map((c) => c.id), ['b']);
  assert.deepEqual(activeCollections(list, 'seasonal', new Date('2027-01-15T23:59:00Z')).map((c) => c.id), ['b']);
  assert.deepEqual(activeCollections(list, 'seasonal', new Date('2027-01-16T00:00:00Z')), []);
});

test('only supported search parameters reach the API', () => {
  assert.deepEqual(collectionQuery({ query: { category: ' kettles ', price: 1, brand: '' } }), { category: 'kettles' });
});
