// Admin API, mounted at /api/admin. Separate sign-in (fw_admin cookie, path /api/admin), backend permission check on
// every route, CSRF on every write (applied to all of /api in app.js), rate limits, and an audit row for every change.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import {
  ADMIN_COOKIE, adminCookieOptions, adminEnabled, checkAdminPassword, hashIp, loadAdmin, requireAdmin, requirePermission, signAdminSession,
} from '../services/admin/adminAuth.js';
import * as admin from '../services/admin/adminService.js';
import { permissionsFor, ROLE_NAMES, ROLES } from '../services/admin/rbac.js';
import { query } from '../db/pool.js';

const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const standard = { standardHeaders: 'draft-7', legacyHeaders: false };

const adminLoginLimiter = rateLimit({ ...standard, windowMs: 15 * 60 * 1000, limit: 10, message: { error: { message: 'Too many attempts, try again later' } } });
const adminAccountLimiter = rateLimit({
  ...standard, windowMs: 60 * 60 * 1000, limit: 5, skipSuccessfulRequests: true,
  keyGenerator: (req) => `admin-login:${String(req.body?.email || '').trim().toLowerCase().slice(0, 255)}`,
  message: { error: { message: 'Too many failed attempts for this admin account. Try again in an hour.' } },
});
const adminWriteLimiter = rateLimit({ ...standard, windowMs: 60 * 1000, limit: 60, message: { error: { message: 'Too many changes, slow down' } } });

const id = z.object({ id: z.coerce.number().int().positive() });
const paging = { limit: z.coerce.number().int().min(1).max(200).optional(), offset: z.coerce.number().int().min(0).max(1_000_000).optional() };
const search = z.string().trim().max(120).optional().transform((v) => v || undefined);
const email = z.string().trim().toLowerCase().email().max(255);

const s = {
  login: z.object({ email, password: z.string().min(1).max(200) }),
  tickets: z.object({ status: z.enum(admin.TICKET_STATUSES).optional(), topic: z.enum(admin.TICKET_TOPICS).optional(), ...paging }),
  ticketUpdate: z.object({
    status: z.enum(admin.TICKET_STATUSES).optional(),
    assignedAdminId: z.number().int().positive().nullable().optional(),
  }).refine((v) => v.status !== undefined || v.assignedAdminId !== undefined, 'Nothing to change'),
  note: z.object({ note: z.string().trim().min(1).max(5000) }),
  coupons: z.object({ verification: z.enum(['unverified', 'verified', 'rejected']).optional(), state: z.enum(['live', 'expired', 'withdrawn']).optional(), q: search, ...paging }),
  couponUpdate: z.object({ verificationStatus: z.enum(['unverified', 'verified', 'rejected']) }),
  users: z.object({ q: search, status: z.enum(['active', 'suspended']).optional(), ...paging }),
  userStatus: z.object({ status: z.enum(['active', 'suspended']) }),
  products: z.object({ q: search, ...paging }),
  affiliate: z.object({ days: z.coerce.number().int().min(1).max(365).optional() }),
  audit: z.object(paging),
  adminCreate: z.object({ email, displayName: z.string().trim().min(1).max(120), role: z.enum(ROLE_NAMES), password: z.string().min(12).max(72) }),
  adminUpdate: z.object({ role: z.enum(ROLE_NAMES).optional(), isActive: z.boolean().optional() })
    .refine((v) => v.role !== undefined || v.isActive !== undefined, 'Nothing to change'),
};

const actor = (req) => ({ id: req.admin.id, ipHash: hashIp(req.ip) });
const me = (a) => ({ ...a, permissions: permissionsFor(a.role), roleLabel: ROLES[a.role]?.label ?? a.role });

router.use(adminEnabled);
router.use(loadAdmin);
// Admin responses hold personal data: never cache them anywhere.
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// ---------- Session ----------
router.post('/auth/login', adminLoginLimiter, validate(s.login), adminAccountLimiter, wrap(async (req, res) => {
  const signedIn = await checkAdminPassword(req.body.email, req.body.password);
  await admin.writeAudit(query, { adminId: signedIn.id, action: 'admin.login', targetType: 'admin', targetId: signedIn.id, ipHash: hashIp(req.ip) });
  res.cookie(ADMIN_COOKIE, signAdminSession(signedIn), adminCookieOptions());
  const { sessionVersion, ...rest } = signedIn;
  res.json({ admin: me(rest) });
}));

router.post('/auth/logout', (req, res) => {
  const { maxAge, ...options } = adminCookieOptions();
  res.clearCookie(ADMIN_COOKIE, options);
  res.status(204).end();
});

router.get('/auth/me', requireAdmin, (req, res) => res.json({ admin: me(req.admin) }));
router.get('/roles', requireAdmin, (req, res) => res.json({ roles: ROLE_NAMES.map((r) => ({ name: r, label: ROLES[r].label, permissions: permissionsFor(r) })) }));

// ---------- Overview ----------
router.get('/dashboard', requirePermission('dashboard.read'), wrap(async (req, res) => res.json(await admin.dashboard())));

// ---------- Support ----------
router.get('/tickets', requirePermission('tickets.read'), validate(s.tickets, 'query'), wrap(async (req, res) => res.json(await admin.listTickets(req.query))));
router.get('/tickets/:id', requirePermission('tickets.read'), validate(id, 'params'), wrap(async (req, res) => res.json(await admin.getTicket(req.params.id))));
router.patch('/tickets/:id', requirePermission('tickets.write'), adminWriteLimiter, validate(id, 'params'), validate(s.ticketUpdate),
  wrap(async (req, res) => res.json(await admin.updateTicket(req.params.id, req.body, actor(req)))));
router.post('/tickets/:id/notes', requirePermission('tickets.write'), adminWriteLimiter, validate(id, 'params'), validate(s.note),
  wrap(async (req, res) => res.status(201).json(await admin.addTicketNote(req.params.id, req.body.note, actor(req)))));

// ---------- Coupons ----------
router.get('/coupons', requirePermission('coupons.read'), validate(s.coupons, 'query'), wrap(async (req, res) => res.json(await admin.listCoupons(req.query))));
router.patch('/coupons/:id', requirePermission('coupons.write'), adminWriteLimiter, validate(id, 'params'), validate(s.couponUpdate),
  wrap(async (req, res) => res.json(await admin.setCouponVerification(req.params.id, req.body.verificationStatus, actor(req)))));

// ---------- Customers ----------
router.get('/users', requirePermission('users.read'), validate(s.users, 'query'), wrap(async (req, res) => res.json(await admin.listUsers(req.query))));
router.patch('/users/:id/status', requirePermission('users.status'), adminWriteLimiter, validate(id, 'params'), validate(s.userStatus),
  wrap(async (req, res) => res.json(await admin.setUserStatus(req.params.id, req.body.status, actor(req)))));

// ---------- Catalogue and affiliate ----------
router.get('/products', requirePermission('catalogue.read'), validate(s.products, 'query'), wrap(async (req, res) => res.json(await admin.listProducts(req.query))));
router.get('/retailers', requirePermission('catalogue.read'), wrap(async (req, res) => res.json({ items: await admin.listRetailers() })));
router.get('/affiliate', requirePermission('affiliate.read'), validate(s.affiliate, 'query'), wrap(async (req, res) => res.json(await admin.affiliateSummary(req.query))));

// ---------- Settings ----------
router.get('/integrations', requirePermission('integrations.read'), wrap(async (req, res) => res.json(await admin.integrations())));
router.get('/audit', requirePermission('audit.read'), validate(s.audit, 'query'), wrap(async (req, res) => res.json({ items: await admin.auditLog(req.query) })));
router.get('/admins', requirePermission('admins.manage'), wrap(async (req, res) => res.json({ items: await admin.listAdmins() })));
router.post('/admins', requirePermission('admins.manage'), adminWriteLimiter, validate(s.adminCreate),
  wrap(async (req, res) => res.status(201).json({ id: await admin.createAdmin(req.body, actor(req)) })));
router.patch('/admins/:id', requirePermission('admins.manage'), adminWriteLimiter, validate(id, 'params'), validate(s.adminUpdate),
  wrap(async (req, res) => res.json(await admin.updateAdmin(req.params.id, req.body, actor(req)))));

export default router;
