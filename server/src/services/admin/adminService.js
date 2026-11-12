// Data access for the admin API. Every figure comes from a database row; nothing is estimated or filled in.
// Every write is paired with an audit-log row in the same transaction.
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/httpError.js';
import { hashAdminPassword, publicAdmin } from './adminAuth.js';
import { ROLE_NAMES } from './rbac.js';

const num = (v) => (v === null || v === undefined ? null : Number(v));
const page = ({ limit = 50, offset = 0 } = {}) => [Math.min(Math.max(Number(limit) || 50, 1), 200), Math.max(Number(offset) || 0, 0)];

export async function writeAudit(run, { adminId, action, targetType = null, targetId = null, details = null, ipHash = null }) {
  await run(
    'INSERT INTO admin_audit_log (admin_id, action, target_type, target_id, details, ip_hash) VALUES (?, ?, ?, ?, ?, ?)',
    [adminId ?? null, action, targetType, targetId === null ? null : String(targetId), details ? JSON.stringify(details) : null, ipHash],
  );
}

// ---------- Dashboard ----------

export async function dashboard() {
  const [[users], [catalogue], [coupons], [clicks], [tickets], transactions] = await Promise.all([
    query(`SELECT COUNT(*) AS total, SUM(status = 'suspended') AS suspended,
                  SUM(created_at >= NOW() - INTERVAL 30 DAY) AS new30d, SUM(email_verified_at IS NOT NULL) AS verified
           FROM users`),
    query(`SELECT (SELECT COUNT(*) FROM products) AS products,
                  (SELECT COUNT(*) FROM retailers WHERE is_active = 1) AS retailers,
                  (SELECT COUNT(*) FROM product_offers) AS offers,
                  (SELECT COUNT(*) FROM product_offers WHERE last_checked_at >= NOW() - INTERVAL ? HOUR) AS freshOffers`,
    [env.catalogue.offerMaxAgeHours]),
    query(`SELECT SUM(is_active = 1 AND (expires_at IS NULL OR expires_at > NOW())) AS live,
                  SUM(verification_status = 'verified') AS verified, SUM(verification_status = 'unverified') AS unverified,
                  SUM(verification_status = 'rejected') AS rejected
           FROM coupons`),
    query(`SELECT COUNT(*) AS clicks30d, COUNT(DISTINCT user_id) AS clickingUsers30d
           FROM affiliate_clicks WHERE clicked_at >= NOW() - INTERVAL 30 DAY`),
    query(`SELECT SUM(status IN ('open','in_progress')) AS openTickets,
                  SUM(status IN ('open','in_progress') AND topic IN ('grievance','privacy','legal')) AS openGrievances
           FROM support_tickets`),
    query(`SELECT status, currency, COUNT(*) AS n, SUM(commission_cents) AS commission
           FROM affiliate_transactions GROUP BY status, currency ORDER BY status, currency`),
  ]);
  return {
    users: { total: num(users.total), suspended: num(users.suspended) ?? 0, new30d: num(users.new30d) ?? 0, verified: num(users.verified) ?? 0 },
    catalogue: { products: num(catalogue.products), retailers: num(catalogue.retailers), offers: num(catalogue.offers), freshOffers: num(catalogue.freshOffers), offerMaxAgeHours: env.catalogue.offerMaxAgeHours },
    coupons: { live: num(coupons.live) ?? 0, verified: num(coupons.verified) ?? 0, unverified: num(coupons.unverified) ?? 0, rejected: num(coupons.rejected) ?? 0 },
    clicks: { last30d: num(clicks.clicks30d), signedInUsers30d: num(clicks.clickingUsers30d) },
    support: { open: num(tickets.openTickets) ?? 0, openGrievances: num(tickets.openGrievances) ?? 0 },
    // Commission as reported by the affiliate network, per status and currency. Never summed across currencies.
    transactions: transactions.map((t) => ({ status: t.status, currency: t.currency, count: num(t.n), commissionCents: num(t.commission) })),
  };
}

// ---------- Support tickets ----------

export const TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'];
export const TICKET_TOPICS = ['general', 'partnership', 'privacy', 'grievance', 'legal'];

const ticketRow = (r) => ({
  id: num(r.id), topic: r.topic, name: r.name, email: r.email, status: r.status,
  userId: num(r.user_id), assignedAdminId: num(r.assigned_admin_id), assignedAdminName: r.assigned_admin_name ?? null,
  createdAt: r.created_at, updatedAt: r.updated_at, resolvedAt: r.resolved_at,
  ...(r.message !== undefined ? { message: r.message } : { preview: r.preview }),
});

export async function listTickets({ status, topic, ...paging } = {}) {
  const where = [];
  const params = [];
  if (status) { where.push('t.status = ?'); params.push(status); }
  if (topic) { where.push('t.topic = ?'); params.push(topic); }
  const [limit, offset] = page(paging);
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, [count]] = await Promise.all([
    query(`SELECT t.id, t.topic, t.name, t.email, t.status, t.user_id, t.assigned_admin_id, t.created_at, t.updated_at, t.resolved_at,
                  LEFT(t.message, 160) AS preview, a.display_name AS assigned_admin_name
           FROM support_tickets t LEFT JOIN admin_users a ON a.id = t.assigned_admin_id
           ${clause} ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
    query(`SELECT COUNT(*) AS n FROM support_tickets t ${clause}`, params),
  ]);
  return { items: rows.map(ticketRow), total: num(count.n) };
}

export async function getTicket(id) {
  const rows = await query(
    `SELECT t.*, a.display_name AS assigned_admin_name FROM support_tickets t
     LEFT JOIN admin_users a ON a.id = t.assigned_admin_id WHERE t.id = ? LIMIT 1`, [id],
  );
  if (!rows[0]) throw notFound('Ticket not found');
  const notes = await query(
    `SELECT n.id, n.note, n.created_at, a.display_name AS admin_name FROM support_ticket_notes n
     LEFT JOIN admin_users a ON a.id = n.admin_id WHERE n.ticket_id = ? ORDER BY n.created_at, n.id`, [id],
  );
  return { ...ticketRow(rows[0]), notes: notes.map((n) => ({ id: num(n.id), note: n.note, adminName: n.admin_name ?? null, createdAt: n.created_at })) };
}

export async function updateTicket(id, { status, assignedAdminId }, actor) {
  await withTransaction(async ({ query: run }) => {
    const [ticket] = await run('SELECT id, status, assigned_admin_id FROM support_tickets WHERE id = ? FOR UPDATE', [id]);
    if (!ticket) throw notFound('Ticket not found');
    const sets = [];
    const params = [];
    const details = {};
    if (status && status !== ticket.status) {
      sets.push('status = ?', 'resolved_at = ?');
      params.push(status, ['resolved', 'closed'].includes(status) ? new Date() : null);
      details.status = { from: ticket.status, to: status };
    }
    if (assignedAdminId !== undefined && num(assignedAdminId) !== num(ticket.assigned_admin_id)) {
      if (assignedAdminId !== null) {
        const [assignee] = await run('SELECT id FROM admin_users WHERE id = ? AND is_active = 1', [assignedAdminId]);
        if (!assignee) throw badRequest('That admin does not exist or is inactive');
      }
      sets.push('assigned_admin_id = ?');
      params.push(assignedAdminId);
      details.assignedAdminId = { from: num(ticket.assigned_admin_id), to: assignedAdminId };
    }
    if (!sets.length) return;
    await run(`UPDATE support_tickets SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    await writeAudit(run, { adminId: actor.id, action: 'ticket.update', targetType: 'ticket', targetId: id, details, ipHash: actor.ipHash });
  });
  return getTicket(id);
}

export async function addTicketNote(id, note, actor) {
  await withTransaction(async ({ query: run }) => {
    const [ticket] = await run('SELECT id FROM support_tickets WHERE id = ?', [id]);
    if (!ticket) throw notFound('Ticket not found');
    await run('INSERT INTO support_ticket_notes (ticket_id, admin_id, note) VALUES (?, ?, ?)', [id, actor.id, note]);
    await writeAudit(run, { adminId: actor.id, action: 'ticket.note', targetType: 'ticket', targetId: id, ipHash: actor.ipHash });
  });
  return getTicket(id);
}

// ---------- Coupons ----------

export async function listCoupons({ verification, state, q, ...paging } = {}) {
  const where = [];
  const params = [];
  if (verification) { where.push('c.verification_status = ?'); params.push(verification); }
  if (state === 'live') where.push('c.is_active = 1 AND (c.expires_at IS NULL OR c.expires_at > NOW())');
  if (state === 'expired') where.push('c.expires_at IS NOT NULL AND c.expires_at <= NOW()');
  if (state === 'withdrawn') where.push('c.is_active = 0');
  if (q) { where.push('(c.description LIKE ? OR c.code LIKE ? OR r.name LIKE ?)'); const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`; params.push(like, like, like); }
  const [limit, offset] = page(paging);
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, [count]] = await Promise.all([
    query(`SELECT c.id, c.code, c.description, c.discount_text, c.starts_at, c.expires_at, c.is_active, c.source, c.offer_type,
                  c.tracking_url, c.verification_status, c.verified_at, c.last_synced_at, r.name AS retailer_name, a.display_name AS verified_by
           FROM coupons c JOIN retailers r ON r.id = c.retailer_id LEFT JOIN admin_users a ON a.id = c.verified_by_admin_id
           ${clause} ORDER BY c.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
    query(`SELECT COUNT(*) AS n FROM coupons c JOIN retailers r ON r.id = c.retailer_id ${clause}`, params),
  ]);
  return {
    total: num(count.n),
    items: rows.map((r) => ({
      id: num(r.id), code: r.code, description: r.description, discountText: r.discount_text, startsAt: r.starts_at, expiresAt: r.expires_at,
      isActive: Boolean(Number(r.is_active)), expired: Boolean(r.expires_at && new Date(r.expires_at) <= new Date()), source: r.source,
      offerType: r.offer_type, hasTrackingUrl: Boolean(r.tracking_url), verificationStatus: r.verification_status, verifiedAt: r.verified_at,
      verifiedBy: r.verified_by ?? null, lastSyncedAt: r.last_synced_at, retailerName: r.retailer_name,
    })),
  };
}

export async function setCouponVerification(id, status, actor) {
  if (!['unverified', 'verified', 'rejected'].includes(status)) throw badRequest('Unknown verification status');
  await withTransaction(async ({ query: run }) => {
    const [coupon] = await run('SELECT id, verification_status FROM coupons WHERE id = ? FOR UPDATE', [id]);
    if (!coupon) throw notFound('Coupon not found');
    const verified = status === 'verified';
    await run('UPDATE coupons SET verification_status = ?, verified_at = ?, verified_by_admin_id = ? WHERE id = ?',
      [status, verified ? new Date() : null, status === 'unverified' ? null : actor.id, id]);
    await writeAudit(run, { adminId: actor.id, action: `coupon.${status}`, targetType: 'coupon', targetId: id, details: { from: coupon.verification_status }, ipHash: actor.ipHash });
  });
  return (await listCouponById(id));
}

async function listCouponById(id) {
  const rows = await query('SELECT id, verification_status, verified_at FROM coupons WHERE id = ?', [id]);
  return { id: num(rows[0].id), verificationStatus: rows[0].verification_status, verifiedAt: rows[0].verified_at };
}

// ---------- Customer accounts ----------

export async function listUsers({ q, status, ...paging } = {}) {
  const where = [];
  const params = [];
  if (status) { where.push('u.status = ?'); params.push(status); }
  if (q) { where.push('(u.email LIKE ? OR u.display_name LIKE ?)'); const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`; params.push(like, like); }
  const [limit, offset] = page(paging);
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, [count]] = await Promise.all([
    query(`SELECT u.id, u.email, u.display_name, u.email_verified_at, u.status, u.google_sub IS NOT NULL AS google_linked, u.created_at,
                  (SELECT COUNT(*) FROM wishlist_items w WHERE w.user_id = u.id) AS wishlist_count,
                  (SELECT COUNT(*) FROM price_alerts p WHERE p.user_id = u.id AND p.is_active = 1) AS alert_count
           FROM users u ${clause} ORDER BY u.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
    query(`SELECT COUNT(*) AS n FROM users u ${clause}`, params),
  ]);
  return {
    total: num(count.n),
    items: rows.map((r) => ({
      id: num(r.id), email: r.email, displayName: r.display_name, emailVerified: Boolean(r.email_verified_at), status: r.status,
      googleLinked: Boolean(Number(r.google_linked)), createdAt: r.created_at, wishlistCount: num(r.wishlist_count), alertCount: num(r.alert_count),
    })),
  };
}

// Suspending raises session_version, which signs the account out everywhere at once.
export async function setUserStatus(id, status, actor) {
  if (!['active', 'suspended'].includes(status)) throw badRequest('Unknown account status');
  await withTransaction(async ({ query: run }) => {
    const [user] = await run('SELECT id, status FROM users WHERE id = ? FOR UPDATE', [id]);
    if (!user) throw notFound('Account not found');
    if (user.status === status) return;
    await run(`UPDATE users SET status = ?${status === 'suspended' ? ', session_version = session_version + 1' : ''} WHERE id = ?`, [status, id]);
    await writeAudit(run, { adminId: actor.id, action: `user.${status === 'suspended' ? 'suspend' : 'reactivate'}`, targetType: 'user', targetId: id, ipHash: actor.ipHash });
  });
  const [row] = await query('SELECT id, status FROM users WHERE id = ?', [id]);
  return { id: num(row.id), status: row.status };
}

// ---------- Catalogue, retailers, affiliate ----------

export async function listProducts({ q, ...paging } = {}) {
  const params = [env.catalogue.offerMaxAgeHours];
  let clause = '';
  if (q) { clause = 'WHERE (p.name LIKE ? OR p.brand LIKE ? OR p.slug LIKE ?)'; const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`; params.push(like, like, like); }
  const [limit, offset] = page(paging);
  const [rows, [count]] = await Promise.all([
    query(`SELECT p.id, p.slug, p.name, p.brand, p.gtin, p.image_url IS NOT NULL AS has_image, c.name AS category,
                  COUNT(o.id) AS offers, SUM(o.last_checked_at >= NOW() - INTERVAL ? HOUR) AS fresh_offers, MAX(o.last_checked_at) AS last_checked_at
           FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN product_offers o ON o.product_id = p.id
           ${clause} GROUP BY p.id ORDER BY p.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
    query(`SELECT COUNT(*) AS n FROM products p ${clause}`, params.slice(1)),
  ]);
  return {
    total: num(count.n),
    items: rows.map((r) => ({
      id: num(r.id), slug: r.slug, name: r.name, brand: r.brand, gtin: r.gtin ?? null, hasImage: Boolean(Number(r.has_image)), category: r.category,
      offers: num(r.offers), freshOffers: num(r.fresh_offers) ?? 0, lastCheckedAt: r.last_checked_at,
    })),
  };
}

export async function listRetailers() {
  const rows = await query(
    `SELECT r.id, r.slug, r.name, r.website_url, r.country, r.is_active,
            (SELECT COUNT(*) FROM product_offers o WHERE o.retailer_id = r.id) AS offers,
            (SELECT MAX(o.last_checked_at) FROM product_offers o WHERE o.retailer_id = r.id) AS last_checked_at,
            (SELECT COUNT(*) FROM coupons c WHERE c.retailer_id = r.id AND c.is_active = 1) AS active_coupons,
            ac.access_status, ac.payout, ac.payout_type, ac.synced_at AS campaign_synced_at
     FROM retailers r LEFT JOIN affiliate_campaigns ac ON ac.retailer_id = r.id AND ac.network = 'cuelinks'
     ORDER BY r.name`,
  );
  return rows.map((r) => ({
    id: num(r.id), slug: r.slug, name: r.name, websiteUrl: r.website_url, country: r.country, isActive: Boolean(Number(r.is_active)),
    offers: num(r.offers), lastCheckedAt: r.last_checked_at, activeCoupons: num(r.active_coupons),
    affiliate: r.access_status ? { network: 'cuelinks', accessStatus: r.access_status, payout: r.payout, payoutType: r.payout_type, syncedAt: r.campaign_synced_at } : null,
  }));
}

export async function affiliateSummary({ days = 30 } = {}) {
  const span = Math.min(Math.max(Number(days) || 30, 1), 365);
  const [clicksByDay, topRetailers, transactions, recent] = await Promise.all([
    query(`SELECT DATE(clicked_at) AS day, COUNT(*) AS clicks FROM affiliate_clicks
           WHERE clicked_at >= CURDATE() - INTERVAL ? DAY GROUP BY DATE(clicked_at) ORDER BY day`, [span - 1]),
    query(`SELECT r.name, COUNT(*) AS clicks FROM affiliate_clicks k JOIN product_offers o ON o.id = k.offer_id
           JOIN retailers r ON r.id = o.retailer_id WHERE k.clicked_at >= NOW() - INTERVAL ? DAY
           GROUP BY r.id ORDER BY clicks DESC LIMIT 10`, [span]),
    query(`SELECT status, currency, COUNT(*) AS n, SUM(sale_amount_cents) AS sales, SUM(commission_cents) AS commission
           FROM affiliate_transactions WHERE transaction_date >= CURDATE() - INTERVAL ? DAY OR transaction_date IS NULL
           GROUP BY status, currency ORDER BY status`, [span]),
    query(`SELECT id, network, external_id, campaign_name, status, sale_amount_cents, commission_cents, currency, transaction_date,
                  click_id IS NOT NULL AS attributed, received_via, synced_at
           FROM affiliate_transactions ORDER BY id DESC LIMIT 25`),
  ]);
  return {
    days: span,
    clicksByDay: clicksByDay.map((r) => ({ day: r.day, clicks: num(r.clicks) })),
    topRetailers: topRetailers.map((r) => ({ name: r.name, clicks: num(r.clicks) })),
    transactions: transactions.map((r) => ({ status: r.status, currency: r.currency, count: num(r.n), saleCents: num(r.sales), commissionCents: num(r.commission) })),
    recent: recent.map((r) => ({
      id: num(r.id), network: r.network, externalId: String(r.external_id), campaignName: r.campaign_name, status: r.status,
      saleCents: num(r.sale_amount_cents), commissionCents: num(r.commission_cents), currency: r.currency, transactionDate: r.transaction_date,
      attributed: Boolean(Number(r.attributed)), receivedVia: r.received_via, syncedAt: r.synced_at,
    })),
  };
}

// Which integrations are configured. Booleans only: no key, secret or address is ever returned.
export async function integrations() {
  const state = await query('SELECT name, value, updated_at FROM integration_state ORDER BY name');
  const imports = await query(`SELECT source_type, source_name, status, rows_read, rows_written, error_count, started_at, finished_at
                               FROM import_runs ORDER BY id DESC LIMIT 10`);
  return {
    configured: {
      cuelinksApi: Boolean(env.cuelinks.apiKey),
      cuelinksPostback: Boolean(env.cuelinks.webhookSecret),
      googleSignIn: Boolean(env.google.clientId && env.google.clientSecret),
      geminiAssistant: Boolean(env.ai.apiKey) && env.ai.dailyRequestLimit > 0,
      email: env.mail.transport === 'smtp' && Boolean(env.mail.smtp.host && env.mail.from),
      contactInbox: Boolean(env.mail.contactInbox),
      mailTransport: env.mail.transport,
    },
    syncState: state.map((s) => ({ name: s.name, value: s.value, updatedAt: s.updated_at })),
    recentImports: imports.map((r) => ({
      sourceType: r.source_type, sourceName: r.source_name, status: r.status, rowsRead: num(r.rows_read), rowsWritten: num(r.rows_written),
      errors: num(r.error_count), startedAt: r.started_at, finishedAt: r.finished_at,
    })),
  };
}

export async function auditLog(paging = {}) {
  const [limit, offset] = page(paging);
  const rows = await query(
    `SELECT l.id, l.action, l.target_type, l.target_id, l.details, l.created_at, a.email AS admin_email
     FROM admin_audit_log l LEFT JOIN admin_users a ON a.id = l.admin_id ORDER BY l.id DESC LIMIT ? OFFSET ?`, [limit, offset],
  );
  return rows.map((r) => ({
    id: num(r.id), action: r.action, targetType: r.target_type, targetId: r.target_id,
    details: typeof r.details === 'string' ? JSON.parse(r.details) : r.details, createdAt: r.created_at, adminEmail: r.admin_email,
  }));
}

// ---------- Admin accounts (super admin only) ----------

export async function listAdmins() {
  const rows = await query('SELECT id, email, display_name, role, is_active, last_login_at, created_at FROM admin_users ORDER BY id');
  return rows.map(publicAdmin);
}

export async function createAdmin({ email, displayName, role, password }, actor = null, run = null) {
  if (!ROLE_NAMES.includes(role)) throw badRequest('Unknown role');
  const hash = await hashAdminPassword(password);
  const work = async (q) => {
    const existing = await q('SELECT id FROM admin_users WHERE email = ?', [email]);
    if (existing.length) throw conflict('An admin with this email already exists');
    const result = await q('INSERT INTO admin_users (email, display_name, password_hash, role) VALUES (?, ?, ?, ?)', [email, displayName, hash, role]);
    await writeAudit(q, { adminId: actor?.id ?? null, action: 'admin.create', targetType: 'admin', targetId: result.insertId, details: { role }, ipHash: actor?.ipHash ?? null });
    return Number(result.insertId);
  };
  return run ? work(run) : withTransaction(({ query: q }) => work(q));
}

// Privilege-escalation guards: nobody changes their own role or status, and the last active super admin cannot be
// demoted or deactivated. Any change signs the target admin out (session_version + 1).
export async function updateAdmin(id, { role, isActive }, actor) {
  if (Number(id) === Number(actor.id)) throw forbidden('You cannot change your own role or status');
  if (role !== undefined && !ROLE_NAMES.includes(role)) throw badRequest('Unknown role');
  await withTransaction(async ({ query: run }) => {
    const [target] = await run('SELECT id, role, is_active FROM admin_users WHERE id = ? FOR UPDATE', [id]);
    if (!target) throw notFound('Admin not found');
    const losesSuper = target.role === 'super_admin' && Number(target.is_active) === 1
      && ((role !== undefined && role !== 'super_admin') || isActive === false);
    if (losesSuper) {
      const [{ n }] = await run("SELECT COUNT(*) AS n FROM admin_users WHERE role = 'super_admin' AND is_active = 1 FOR UPDATE");
      if (Number(n) <= 1) throw conflict('There must always be at least one active super admin');
    }
    const sets = [];
    const params = [];
    if (role !== undefined && role !== target.role) { sets.push('role = ?'); params.push(role); }
    if (isActive !== undefined && Boolean(Number(target.is_active)) !== isActive) { sets.push('is_active = ?'); params.push(isActive ? 1 : 0); }
    if (!sets.length) return;
    await run(`UPDATE admin_users SET ${sets.join(', ')}, session_version = session_version + 1 WHERE id = ?`, [...params, id]);
    await writeAudit(run, {
      adminId: actor.id, action: 'admin.update', targetType: 'admin', targetId: id,
      details: { role: role !== undefined ? { from: target.role, to: role } : undefined, isActive }, ipHash: actor.ipHash,
    });
  });
  const [row] = await query('SELECT id, email, display_name, role, is_active, last_login_at, created_at FROM admin_users WHERE id = ?', [id]);
  return publicAdmin(row);
}
