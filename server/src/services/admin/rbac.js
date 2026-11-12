// Admin roles and permissions. The database stores only each admin's role; what a role may do is defined here, so it
// is reviewed in code and covered by tests. Every admin API route names the permission it needs (routes/admin.js).

export const PERMISSIONS = Object.freeze([
  'dashboard.read',
  'tickets.read', 'tickets.write',
  'coupons.read', 'coupons.write',
  'users.read', 'users.status',
  'catalogue.read',
  'affiliate.read',
  'integrations.read',
  'audit.read',
  'admins.manage',
]);

const ALL = PERMISSIONS;

export const ROLES = Object.freeze({
  super_admin: { label: 'Super Admin', permissions: ALL },
  operations_admin: {
    label: 'Operations Admin',
    permissions: ['dashboard.read', 'tickets.read', 'tickets.write', 'coupons.read', 'coupons.write', 'users.read', 'users.status',
      'catalogue.read', 'affiliate.read', 'integrations.read', 'audit.read'],
  },
  product_manager: {
    label: 'Product Manager',
    permissions: ['dashboard.read', 'coupons.read', 'coupons.write', 'catalogue.read', 'affiliate.read'],
  },
  support_agent: {
    label: 'Support Agent',
    permissions: ['dashboard.read', 'tickets.read', 'tickets.write', 'users.read'],
  },
  analyst: {
    label: 'Analyst',
    permissions: ['dashboard.read', 'coupons.read', 'catalogue.read', 'affiliate.read'],
  },
});

export const ROLE_NAMES = Object.freeze(Object.keys(ROLES));

export function permissionsFor(role) {
  return ROLES[role] ? [...ROLES[role].permissions] : [];
}

export function can(role, permission) {
  if (!PERMISSIONS.includes(permission)) throw new Error(`Unknown permission: ${permission}`);
  return permissionsFor(role).includes(permission);
}
