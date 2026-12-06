/* نقش‌ها و مجوزها — هم‌ارز src/lib/permissions.ts در سمت سرور */

export const ALL_PERMISSIONS = [
  'dashboard.view',
  'vehicles.view',
  'vehicles.manage',
  'inspections.view',
  'inspections.create',
  'plate.view',
  'schedule.view',
  'reports.view',
  'reports.export',
  'mail.view',
  'security.view',
  'security.events.manage',
  'security.lines.manage',
  'security.violations.manage',
  'security.review',
  'guest.view',
  'guest.entry',
  'guest.exit',
  'admin.users',
  'admin.roles',
  'admin.logs',
  'admin.settings',
  'admin.backup',
];

export const ROLE_IDS = ['admin', 'manager', 'inspector', 'viewer', 'guard'];

export const DEFAULT_ROLE_PERMISSIONS = {
  admin: [...ALL_PERMISSIONS],
  manager: [
    'dashboard.view',
    'vehicles.view',
    'vehicles.manage',
    'inspections.view',
    'inspections.create',
    'plate.view',
    'schedule.view',
    'reports.view',
    'reports.export',
    'mail.view',
    'security.view',
    'security.events.manage',
    'security.lines.manage',
    'security.violations.manage',
    'security.review',
    'admin.logs',
  ],
  inspector: [
    'dashboard.view',
    'vehicles.view',
    'inspections.view',
    'inspections.create',
    'plate.view',
    'schedule.view',
    'mail.view',
  ],
  viewer: [
    'dashboard.view',
    'vehicles.view',
    'inspections.view',
    'plate.view',
    'schedule.view',
    'reports.view',
    'mail.view',
  ],
  guard: [
    'security.view',
    'security.events.manage',
    'security.violations.manage',
  ],
};

export function effectivePermissions(roleId, stored) {
  if (roleId === 'admin') return [...ALL_PERMISSIONS];
  const list = Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_ROLE_PERMISSIONS[roleId] || [];
  return list.filter((permission) => ALL_PERMISSIONS.includes(permission));
}
