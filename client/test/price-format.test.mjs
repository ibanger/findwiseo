import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPrice, toMinorUnits, currencySymbol, MARKET_CURRENCY } from '../src/lib/api.js';

test('the market currency is INR', () => {
  assert.equal(MARKET_CURRENCY, 'INR');
});

test('INR prices use Indian digit grouping and the rupee sign', () => {
  assert.equal(formatPrice(12345600, 'INR'), '₹1,23,456.00');
  assert.equal(formatPrice(95000), '₹950.00', 'INR is the default');
});

test('each price is formatted in its own currency, not the market currency', () => {
  assert.equal(formatPrice(1999, 'USD'), '$19.99');
  assert.equal(formatPrice(1999, 'GBP'), '£19.99');
  assert.match(formatPrice(1999, 'EUR'), /€19\.99/);
});

test('a missing price is shown as unavailable, never as zero', () => {
  assert.equal(formatPrice(null, 'INR'), 'Price unavailable');
  assert.equal(formatPrice(undefined), 'Price unavailable');
});

test('typed prices convert to minor units exactly', () => {
  assert.equal(toMinorUnits('1299'), 129900);
  assert.equal(toMinorUnits('1299.5'), 129950);
  assert.equal(toMinorUnits('0.29'), 29, 'no floating-point error (0.29 * 100 = 28.999...)');
  assert.equal(toMinorUnits(' 25000 '), 2500000);
});

test('invalid or non-positive prices are rejected', () => {
  for (const bad of ['', '0', '0.00', '-5', '12.345', 'abc', '1e5', null, undefined]) {
    assert.equal(toMinorUnits(bad), null, `"${bad}" must be rejected`);
  }
});

test('currencySymbol gives the symbol for form labels', () => {
  assert.equal(currencySymbol('INR'), '₹');
  assert.equal(currencySymbol('USD'), '$');
});
