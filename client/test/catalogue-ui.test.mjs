import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeries } from '../src/lib/priceSeries.js';
import { formatCheckedAt } from '../src/lib/api.js';

// Minimal browser globals for the compare tray. Storage can be switched off to test the fallback.
const store = new Map();
let storageWorks = true;
globalThis.window = {
  localStorage: {
    getItem: (k) => { if (!storageWorks) throw new Error('blocked'); return store.has(k) ? store.get(k) : null; },
    setItem: (k, v) => { if (!storageWorks) throw new Error('blocked'); store.set(k, String(v)); },
  },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};
const tray = await import('../src/lib/compareTray.js');

beforeEach(() => {
  store.clear();
  storageWorks = true;
  tray.setCompareIds([]);
});

test('the compare tray holds up to 4 distinct products', () => {
  for (const id of [1, 2, 3, 4]) assert.deepEqual(tray.addToCompare(id), { ok: true });
  assert.equal(tray.addToCompare(5).ok, false);
  assert.equal(tray.addToCompare(2).ok, false, 'duplicates are refused');
  assert.deepEqual(tray.getCompareIds(), [1, 2, 3, 4]);
  tray.removeFromCompare(2);
  assert.deepEqual(tray.getCompareIds(), [1, 3, 4]);
});

test('the compare tray ignores corrupted storage and still works when storage is blocked', () => {
  store.set('findwiseo.compare.v1', '{"not":"an array"}');
  assert.deepEqual(tray.getCompareIds(), []);
  storageWorks = false;
  assert.deepEqual(tray.addToCompare(7), { ok: true });
  assert.deepEqual(tray.getCompareIds(), [7]);
});

test('price series group by retailer, sort by time and leave out other currencies', () => {
  const series = buildSeries([
    { retailer: 'Shop B', priceCents: 900, currency: 'INR', recordedAt: '2026-11-02T00:00:00Z' },
    { retailer: 'Shop A', priceCents: 1000, currency: 'INR', recordedAt: '2026-11-03T00:00:00Z' },
    { retailer: 'Shop A', priceCents: 1100, currency: 'INR', recordedAt: '2026-11-01T00:00:00Z' },
    { retailer: 'Shop C', priceCents: 5, currency: 'USD', recordedAt: '2026-11-01T00:00:00Z' },
    { retailer: 'Shop A', priceCents: 1, currency: 'INR', recordedAt: 'not a date' },
  ], 'INR');
  assert.deepEqual(series.map((s) => s.retailer), ['Shop B', 'Shop A']);
  assert.deepEqual(series[1].points.map((p) => p.price), [1100, 1000]);
});

test('price check times read naturally and never invent a time', () => {
  const now = Date.parse('2026-11-11T12:00:00Z');
  assert.equal(formatCheckedAt('2026-11-11T11:59:50Z', now), 'Just now');
  assert.equal(formatCheckedAt('2026-11-11T11:15:00Z', now), '45 min ago');
  assert.equal(formatCheckedAt('2026-11-11T09:00:00Z', now), '3 h ago');
  assert.equal(formatCheckedAt('2026-11-08T12:00:00Z', now), '3 days ago');
  assert.equal(formatCheckedAt(null, now), 'Not recorded');
});
