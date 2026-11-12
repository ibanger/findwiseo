import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAV, navFor, formatMoney, formatCount } from '../src/lib.js';
import { ROLES, PERMISSIONS } from '../../server/src/services/admin/rbac.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every sidebar entry names a permission the server defines', () => {
  for (const item of NAV) assert.ok(PERMISSIONS.includes(item.permission), item.label);
});

test('the sidebar shows each role only what its permissions allow', () => {
  const labels = (role) => navFor(ROLES[role].permissions).map((n) => n.label);
  assert.equal(labels('super_admin').length, NAV.length);
  assert.deepEqual(labels('support_agent'), ['Dashboard', 'Support & grievances', 'Customers']);
  assert.ok(!labels('analyst').includes('Customers'));
  assert.ok(!labels('operations_admin').includes('Admins'));
  assert.deepEqual(navFor([]), []);
});

test('missing money and counts are shown as a dash, never as zero', () => {
  assert.equal(formatMoney(null, 'INR'), '—');
  assert.equal(formatMoney(12345, null), '—');
  assert.match(formatMoney(12345, 'INR'), /123\.45/);
  assert.equal(formatCount(undefined), '—');
  assert.equal(formatCount(0), '0');
});

test('the admin app is never indexed and cannot be framed', () => {
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<meta name="robots" content="noindex, nofollow"/);
  assert.equal(fs.readFileSync(path.join(root, 'public/robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
  const headers = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers[0].headers;
  assert.deepEqual(headers.find((h) => h.key === 'X-Frame-Options'), { key: 'X-Frame-Options', value: 'DENY' });
  assert.ok(headers.some((h) => h.key === 'X-Robots-Tag' && /noindex/.test(h.value)));
});

test('the admin app talks only to /api/admin and /api/csrf, and stores nothing in browser storage', () => {
  const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter((f) => /\.(jsx?|mjs)$/.test(f));
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, 'src', f), 'utf8');
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(text), `${f} uses browser storage`);
    for (const m of text.matchAll(/fetch\(\s*[`'"]([^`'"]+)/g)) assert.ok(/^\/api\/(admin|csrf)/.test(m[1]), `${f}: ${m[1]}`);
  }
});
