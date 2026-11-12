// Admin authentication: a separate account table, password check, signed session cookie scoped to /api/admin, and a
// per-request check against the database (so deactivation and role changes take effect immediately).
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { HttpError, forbidden, unauthorized } from '../../utils/httpError.js';
import { can, ROLE_NAMES } from './rbac.js';

export const ADMIN_COOKIE = 'fw_admin';
export const ADMIN_COOKIE_PATH = '/api/admin';
const AUDIENCE = 'findwiseo-admin';
const BCRYPT_ROUNDS = 12;
// Same cost as a real check, so an unknown email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('admin-timing-equaliser-not-a-password', BCRYPT_ROUNDS);

export const MIN_ADMIN_PASSWORD_LENGTH = 12;

export function adminCookieOptions() {
  return {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: 'strict',
    path: ADMIN_COOKIE_PATH,
    maxAge: env.admin.sessionTtlSeconds * 1000,
  };
}

export function signAdminSession(admin, secret = env.admin.jwtSecret) {
  return jwt.sign({ sub: String(admin.id), sv: Number(admin.sessionVersion || 0) }, secret, {
    algorithm: 'HS256',
    audience: AUDIENCE,
    expiresIn: env.admin.sessionTtlSeconds,
  });
}

export function verifyAdminToken(token, secret = env.admin.jwtSecret) {
  try {
    return jwt.verify(token, secret, { algorithms: ['HS256'], audience: AUDIENCE });
  } catch {
    return null;
  }
}

export function publicAdmin(row) {
  return {
    id: Number(row.id),
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isActive: Boolean(Number(row.is_active)),
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at ?? null,
  };
}

const ADMIN_COLUMNS = 'id, email, display_name, role, is_active, session_version, last_login_at, created_at';

// Replaceable in tests.
export const adminStore = {
  async findForLogin(email, run = defaultQuery) {
    const rows = await run(`SELECT ${ADMIN_COLUMNS}, password_hash FROM admin_users WHERE email = ? LIMIT 1`, [email]);
    return rows[0] || null;
  },
  async findById(id, run = defaultQuery) {
    const rows = await run(`SELECT ${ADMIN_COLUMNS} FROM admin_users WHERE id = ? LIMIT 1`, [id]);
    return rows[0] || null;
  },
  async recordLogin(id, run = defaultQuery) {
    await run('UPDATE admin_users SET last_login_at = NOW() WHERE id = ?', [id]);
  },
};

export async function checkAdminPassword(email, password) {
  const row = await adminStore.findForLogin(String(email).trim().toLowerCase());
  const ok = await bcrypt.compare(String(password), row ? row.password_hash : DUMMY_HASH);
  if (!row || !ok || !Number(row.is_active)) throw unauthorized('Invalid email or password');
  await adminStore.recordLogin(row.id);
  return { ...publicAdmin(row), sessionVersion: Number(row.session_version) };
}

export async function hashAdminPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    throw new Error(`Admin passwords must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters`);
  }
  if (Buffer.byteLength(password) > 72) throw new Error('Admin passwords must be at most 72 bytes');
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

// One-way hash of the client IP for the audit log. Keyed with the admin secret, so it cannot be reversed by lookup.
export function hashIp(ip, secret = env.admin.jwtSecret) {
  if (!ip) return null;
  return crypto.createHmac('sha256', `admin-ip:${secret}`).update(String(ip)).digest('hex');
}

// The admin API is switched off when no admin secret is configured (production without ADMIN_JWT_SECRET).
export function adminEnabled(req, res, next) {
  if (!env.admin.enabled) return next(new HttpError(503, 'The admin API is not configured on this server'));
  return next();
}

// Attaches req.admin when the admin cookie is valid, the account is active and the session version is current.
export async function loadAdmin(req, res, next) {
  const token = req.cookies?.[ADMIN_COOKIE];
  if (!token) return next();
  const payload = verifyAdminToken(token);
  if (!payload) return next();
  try {
    const row = await adminStore.findById(Number(payload.sub));
    if (row && Number(row.is_active) && Number(row.session_version) === Number(payload.sv || 0) && ROLE_NAMES.includes(row.role)) {
      req.admin = publicAdmin(row);
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireAdmin(req, res, next) {
  if (!req.admin) return next(unauthorized('Admin sign-in required'));
  return next();
}

// Route guard: the signed-in admin's role must grant this permission.
export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.admin) return next(unauthorized('Admin sign-in required'));
    if (!can(req.admin.role, permission)) return next(forbidden('Your admin role does not allow this'));
    return next();
  };
}
