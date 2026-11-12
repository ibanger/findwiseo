// Shared admin helpers: API calls (with the CSRF token), navigation by permission, and display formatting.
// No secrets live here: the browser holds only the HttpOnly admin cookie, which scripts cannot read.

let csrfToken = null;

async function getCsrf() {
  if (csrfToken) return csrfToken;
  const res = await fetch('/api/csrf', { credentials: 'same-origin' });
  csrfToken = (await res.json()).csrfToken;
  return csrfToken;
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body, query } = {}) {
  const qs = query ? `?${new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== '' && v !== null))}` : '';
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['X-CSRF-Token'] = await getCsrf();
  }
  const res = await fetch(`/api/admin${path}${qs}`, { method, headers, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.message || `Request failed (${res.status})`);
  return data;
}

// Sidebar entries. Each one is shown only when the signed-in role has its permission; the server checks again.
export const NAV = [
  { to: '/', label: 'Dashboard', permission: 'dashboard.read' },
  { to: '/tickets', label: 'Support & grievances', permission: 'tickets.read' },
  { to: '/coupons', label: 'Coupons', permission: 'coupons.read' },
  { to: '/users', label: 'Customers', permission: 'users.read' },
  { to: '/catalogue', label: 'Catalogue', permission: 'catalogue.read' },
  { to: '/affiliate', label: 'Affiliate', permission: 'affiliate.read' },
  { to: '/integrations', label: 'Integrations', permission: 'integrations.read' },
  { to: '/audit', label: 'Audit log', permission: 'audit.read' },
  { to: '/admins', label: 'Admins', permission: 'admins.manage' },
];

export function navFor(permissions = []) {
  return NAV.filter((item) => permissions.includes(item.permission));
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

// Minor units to a currency string. Null stays "—": a missing figure is never shown as zero.
export function formatMoney(cents, currency) {
  if (cents === null || cents === undefined || !currency) return '—';
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(cents) / 100);
  } catch {
    return `${(Number(cents) / 100).toFixed(2)} ${currency}`;
  }
}

export function formatCount(n) {
  return n === null || n === undefined ? '—' : Number(n).toLocaleString('en-IN');
}

export const TICKET_STATUS_LABELS = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
export const TOPIC_LABELS = { general: 'General', partnership: 'Partnership', privacy: 'Privacy request', grievance: 'Grievance', legal: 'Legal notice' };
