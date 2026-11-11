import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertMinor } from '../src/lib/currency.js';

const rates = { EUR: 1, INR: 104.254, USD: 1.1127, GBP: 0.83618 };

test('estimates convert through the euro using ECB per-EUR rates', () => {
  // 1,04,254.00 INR is exactly 1,000 EUR, which is 1,112.70 USD.
  assert.equal(convertMinor(10425400, 'INR', 'USD', rates), 111270);
  assert.equal(convertMinor(10425400, 'INR', 'EUR', rates), 100000);
  assert.equal(convertMinor(999, 'INR', 'INR', rates), 999, 'same currency is unchanged');
});

test('no estimate without both rates or without an amount', () => {
  assert.equal(convertMinor(100, 'INR', 'JPY', rates), null);
  assert.equal(convertMinor(100, 'INR', 'USD', null), null);
  assert.equal(convertMinor(null, 'INR', 'USD', rates), null);
});
