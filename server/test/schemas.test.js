import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../src/validation/schemas.js';

test('registration rejects a short password and an invalid email', () => {
  assert.equal(s.registerSchema.safeParse({ email: 'a@b.co', password: 'short', displayName: 'A' }).success, false);
  assert.equal(s.registerSchema.safeParse({ email: 'not-email', password: 'longenough', displayName: 'A' }).success, false);
});

test('registration normalises the email to lower case and trims the name', () => {
  const parsed = s.registerSchema.parse({ email: '  Person@Example.COM ', password: 'longenough', displayName: '  Asha  ' });
  assert.equal(parsed.email, 'person@example.com');
  assert.equal(parsed.displayName, 'Asha');
});

test('login requires an email and a non-empty password', () => {
  assert.equal(s.loginSchema.safeParse({ email: 'a@b.co', password: '' }).success, false);
  assert.equal(s.loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success, true);
});

test('product search applies defaults and coerces numeric strings', () => {
  const parsed = s.productSearchSchema.parse({ minPrice: '100', page: '2' });
  assert.equal(parsed.sort, 'relevance');
  assert.equal(parsed.pageSize, 20);
  assert.equal(parsed.minPrice, 100);
  assert.equal(parsed.page, 2);
});

test('product search rejects an unknown sort value', () => {
  assert.equal(s.productSearchSchema.safeParse({ sort: 'random' }).success, false);
});

test('product search caps the page size', () => {
  assert.equal(s.productSearchSchema.safeParse({ pageSize: '500' }).success, false);
});

test('compare turns a comma-separated id list into numbers', () => {
  const parsed = s.compareSchema.parse({ ids: '3, 7' });
  assert.deepEqual(parsed.ids, [3, 7]);
});

test('compare requires at least two and at most four products', () => {
  assert.equal(s.compareSchema.safeParse({ ids: '1' }).success, false);
  assert.equal(s.compareSchema.safeParse({ ids: '1,2,3,4,5' }).success, false);
  assert.equal(s.compareSchema.safeParse({ ids: '1,abc' }).success, false);
});

test('wishlist and alert payloads require positive integers', () => {
  assert.equal(s.wishlistAddSchema.safeParse({ productId: 0 }).success, false);
  assert.equal(s.alertCreateSchema.safeParse({ productId: 1, targetPrice: 12.5 }).success, false);
  assert.equal(s.alertCreateSchema.safeParse({ productId: 1, targetPrice: 1250 }).success, true);
});

test('preferences accept only 3-letter currency and 2-letter country codes', () => {
  assert.equal(s.preferencesSchema.safeParse({ currency: 'inr', country: 'in' }).success, true);
  assert.equal(s.preferencesSchema.parse({ currency: 'inr' }).currency, 'INR');
  assert.equal(s.preferencesSchema.safeParse({ currency: 'RUPEE' }).success, false);
});

test('contact requires a real message length and a valid email', () => {
  assert.equal(s.contactSchema.safeParse({ name: 'A', email: 'a@b.co', message: 'short' }).success, false);
  assert.equal(s.contactSchema.safeParse({ name: 'A', email: 'a@b.co', message: 'This is long enough.' }).success, true);
});

test('assistant query caps the question length', () => {
  assert.equal(s.assistantQuerySchema.safeParse({ question: 'ok' }).success, false);
  assert.equal(s.assistantQuerySchema.safeParse({ question: 'x'.repeat(1001) }).success, false);
});

test('registration rejects passwords longer than 72 bytes (bcrypt would truncate them)', () => {
  const long = 'a'.repeat(73);
  assert.equal(s.registerSchema.safeParse({ email: 'a@b.co', password: long, displayName: 'A' }).success, false);
  assert.equal(s.registerSchema.safeParse({ email: 'a@b.co', password: 'a'.repeat(72), displayName: 'A' }).success, true);
});

test('registration counts multi-byte characters by bytes, not characters', () => {
  // 30 characters of 3 bytes each = 90 bytes, which must be rejected even though it is under 72 characters.
  const multibyte = '₹'.repeat(30);
  assert.equal(s.registerSchema.safeParse({ email: 'a@b.co', password: multibyte, displayName: 'A' }).success, false);
});

test('price history days defaults to 90 and is capped at 365', () => {
  assert.equal(s.priceHistoryQuery.parse({}).days, 90);
  assert.equal(s.priceHistoryQuery.parse({ days: '30' }).days, 30);
  assert.equal(s.priceHistoryQuery.safeParse({ days: '0' }).success, false);
  assert.equal(s.priceHistoryQuery.safeParse({ days: '366' }).success, false);
  assert.equal(s.priceHistoryQuery.safeParse({ days: '-5' }).success, false);
});
