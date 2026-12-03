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
  'admin.users',
  'admin.roles',
  'admin.logs',
  'admin.settings',
];

export const ROLE_IDS = ['admin', 'manager', 'inspector', 'viewer'];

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
};

export function effectivePermissions(roleId, stored) {
  if (roleId === 'admin') return [...ALL_PERMISSIONS];
  const list = Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_ROLE_PERMISSIONS[roleId] || [];
  return list.filter((permission) => ALL_PERMISSIONS.includes(permission));
}
