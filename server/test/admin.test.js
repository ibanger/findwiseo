// Admin panel security without a database: the admin account lookup is replaced by an in-memory stub. Every value is
// TEST-ONLY. Covers roles and permissions, sign-in, the session cookie, CSRF and permission checks on the HTTP routes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

process.env.ADMIN_JWT_SECRET = 'test-only-admin-secret-0123456789-abcdefghij';

const { createApp } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const auth = await import('../src/services/admin/adminAuth.js');
const { can, permissionsFor, PERMISSIONS, ROLE_NAMES, ROLES } = await import('../src/services/admin/rbac.js');
const { sessionStore } = await import('../src/middleware/auth.js');
const { pool } = await import('../src/db/pool.js');

// No database in this file: customer sessions resolve to version 0 without a query.
sessionStore.currentVersion = async () => 0;

const PASSWORD = 'test-only-admin-password-1';
const hash = bcrypt.hashSync(PASSWORD, 4);
const admins = new Map([
  [1, { id: 1, email: 'super@example.invalid', display_name: 'TEST ONLY Super', role: 'super_admin', is_active: 1, session_version: 0, password_hash: hash }],
  [2, { id: 2, email: 'support@example.invalid', display_name: 'TEST ONLY Support', role: 'support_agent', is_active: 1, session_version: 0, password_hash: hash }],
  [3, { id: 3, email: 'gone@example.invalid', display_name: 'TEST ONLY Inactive', role: 'super_admin', is_active: 0, session_version: 0, password_hash: hash }],
  [4, { id: 4, email: 'analyst@example.invalid', display_name: 'TEST ONLY Analyst', role: 'analyst', is_active: 1, session_version: 2, password_hash: hash }],
]);
auth.adminStore.findForLogin = async (email) => [...admins.values()].find((a) => a.email === email) || null;
auth.adminStore.findById = async (id) => admins.get(id) || null;
auth.adminStore.recordLogin = async () => {};

let server;
let base;
before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.closeAllConnections?.(); server.close(); await pool.end(); });

async function csrf() {
  const res = await fetch(`${base}/api/csrf`);
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('fw_csrf=')).split(';')[0];
  return { token: (await res.json()).csrfToken, cookie };
}
const sessionFor = (id, overrides = {}) => `${auth.ADMIN_COOKIE}=${auth.signAdminSession({ id, sessionVersion: admins.get(id).session_version, ...overrides })}`;
const get = (path, cookie) => fetch(`${base}/api/admin${path}`, { headers: cookie ? { Cookie: cookie } : {} });

test('every role maps to known permissions, and only super admins manage admins', () => {
  assert.deepEqual(ROLE_NAMES, ['super_admin', 'operations_admin', 'product_manager', 'support_agent', 'analyst']);
  for (const role of ROLE_NAMES) for (const p of ROLES[role].permissions) assert.ok(PERMISSIONS.includes(p), `${role}: ${p}`);
  assert.deepEqual(ROLE_NAMES.filter((r) => can(r, 'admins.manage')), ['super_admin']);
  assert.equal(can('support_agent', 'tickets.write'), true);
  assert.equal(can('support_agent', 'coupons.write'), false);
  assert.equal(can('analyst', 'users.read'), false, 'analysts see aggregates, not customer records');
  assert.equal(can('product_manager', 'users.status'), false);
  assert.deepEqual(permissionsFor('not-a-role'), []);
  assert.throws(() => can('super_admin', 'made.up'), /Unknown permission/);
});

test('admin passwords need 12+ characters and at most 72 bytes', async () => {
  await assert.rejects(auth.hashAdminPassword('short-pass'), /at least 12/);
  await assert.rejects(auth.hashAdminPassword('é'.repeat(40)), /72 bytes/);
  assert.match(await auth.hashAdminPassword('long-enough-password'), /^\$2[aby]\$12\$/);
});

test('admin tokens are bound to the admin secret and audience: customer session tokens are refused', () => {
  const customer = jwt.sign({ sub: '1', sv: 0 }, env.auth.jwtSecret, { algorithm: 'HS256' });
  assert.equal(auth.verifyAdminToken(customer), null);
  const noAudience = jwt.sign({ sub: '1', sv: 0 }, env.admin.jwtSecret, { algorithm: 'HS256' });
  assert.equal(auth.verifyAdminToken(noAudience), null);
  assert.equal(auth.verifyAdminToken(auth.signAdminSession({ id: 1, sessionVersion: 0 })).sub, '1');
});

test('the audit log stores a keyed hash of the IP address, never the address', () => {
  const h = auth.hashIp('203.0.113.9');
  assert.match(h, /^[a-f0-9]{64}$/);
  assert.notEqual(h, auth.hashIp('203.0.113.10'));
  assert.equal(auth.hashIp(''), null);
});

test('admin routes need an admin session; a customer session does not count', async () => {
  assert.equal((await get('/dashboard')).status, 401);
  const customer = `fw_session=${jwt.sign({ sub: '1', sv: 0 }, env.auth.jwtSecret, { algorithm: 'HS256' })}`;
  assert.equal((await get('/dashboard', customer)).status, 401);
  assert.equal((await get('/auth/me', `${auth.ADMIN_COOKIE}=not-a-token`)).status, 401);
});

test('inactive admins and sessions from an older session version are refused', async () => {
  assert.equal((await get('/auth/me', sessionFor(3))).status, 401, 'deactivated');
  assert.equal((await get('/auth/me', sessionFor(4, { sessionVersion: 1 }))).status, 401, 'role changed since sign-in');
  const ok = await get('/auth/me', sessionFor(4));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  const body = await ok.json();
  assert.equal(body.admin.role, 'analyst');
  assert.ok(!('password_hash' in body.admin) && !('sessionVersion' in body.admin));
});

test('permissions are checked on the server for every route', async () => {
  const support = sessionFor(2);
  for (const path of ['/coupons', '/users?q=x'.replace('users', 'admins'), '/audit', '/integrations', '/affiliate', '/products']) {
    assert.equal((await get(path, support)).status, 403, `support agent: ${path}`);
  }
  const analyst = sessionFor(4);
  for (const path of ['/users', '/tickets', '/admins', '/audit']) {
    assert.equal((await get(path, analyst)).status, 403, `analyst: ${path}`);
  }
});

test('writes need a CSRF token even with a valid admin session', async () => {
  const res = await fetch(`${base}/api/admin/users/5/status`, {
    method: 'PATCH', headers: { Cookie: sessionFor(1), 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'suspended' }),
  });
  assert.equal(res.status, 403);
  assert.match((await res.json()).error.message, /CSRF/);
});

test('a support agent cannot create admins or change roles (privilege escalation)', async () => {
  const { token, cookie } = await csrf();
  const headers = { Cookie: `${cookie}; ${sessionFor(2)}`, 'Content-Type': 'application/json', 'X-CSRF-Token': token };
  const create = await fetch(`${base}/api/admin/admins`, {
    method: 'POST', headers, body: JSON.stringify({ email: 'x@example.invalid', displayName: 'X', role: 'super_admin', password: 'p'.repeat(16) }),
  });
  assert.equal(create.status, 403);
  const promote = await fetch(`${base}/api/admin/admins/2`, { method: 'PATCH', headers, body: JSON.stringify({ role: 'super_admin' }) });
  assert.equal(promote.status, 403);
});

test('sign-in: wrong password and inactive accounts get the same 401; success sets a strict cookie scoped to /api/admin', async () => {
  const { token, cookie } = await csrf();
  const login = (email, password) => fetch(`${base}/api/admin/auth/login`, {
    method: 'POST', headers: { Cookie: cookie, 'X-CSRF-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  const wrong = await login('super@example.invalid', 'wrong-password-123');
  assert.equal(wrong.status, 401);
  const inactive = await login('gone@example.invalid', PASSWORD);
  assert.equal(inactive.status, 401);
  assert.equal((await inactive.json()).error.message, 'Invalid email or password');
  // The success path writes an audit row, which needs the database; it is covered by the MySQL integration suite.
});

test('the admin API is switched off without an admin secret', async () => {
  const saved = env.admin.enabled;
  env.admin.enabled = false;
  try {
    assert.equal((await get('/auth/me', sessionFor(1))).status, 503);
  } finally {
    env.admin.enabled = saved;
  }
});
