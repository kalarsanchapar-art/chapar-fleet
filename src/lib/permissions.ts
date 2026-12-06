import type { Permission, RoleId, RolePermissions } from '../types';

export const ALL_PERMISSIONS: Permission[] = [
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
  'admin.backup',
  'admin.users',
  'admin.roles',
  'admin.logs',
  'admin.settings',
];

export const PERMISSION_LABELS: Record<Permission, string> = {
  'dashboard.view': 'مشاهده داشبورد',
  'vehicles.view': 'مشاهده خودروها',
  'vehicles.manage': 'افزودن و ویرایش خودرو',
  'inspections.view': 'مشاهده سوابق بازرسی',
  'inspections.create': 'ثبت بازرسی دوره‌ای',
  'plate.view': 'جستجوی پلاک',
  'schedule.view': 'برنامه بازرسی‌ها',
  'reports.view': 'مشاهده گزارش‌ها',
  'reports.export': 'خروجی اکسل و PDF',
  'mail.view': 'دسترسی به ایمیل سازمانی',
  'admin.users': 'مدیریت کاربران',
  'admin.roles': 'مدیریت نقش‌ها و دسترسی‌ها',
  'admin.logs': 'مشاهده گزارش فعالیت‌ها',
  'admin.settings': 'تنظیمات و شخصی‌سازی سامانه',
  'security.view': 'مشاهده ماژول حراست',
  'security.events.manage': 'ثبت ورود و خروج کامیون',
  'security.lines.manage': 'مدیریت خطوط و شیفت‌های حراست',
  'security.violations.manage': 'ثبت و پیگیری تخلفات',
  'security.review': 'بررسی درخواست اصلاح تردد خودرو',
  'guest.view': 'مشاهده ورود و خروج خودروهای مهمان',
  'guest.entry': 'ثبت ورود مهمان',
  'guest.exit': 'ثبت خروج خودروی مهمان',
  'admin.backup': 'پشتیبان‌گیری از داده‌ها و تصاویر',
};

export const PERMISSION_GROUPS: { title: string; permissions: Permission[] }[] = [
  {
    title: 'داشبورد و پایش',
    permissions: ['dashboard.view', 'schedule.view'],
  },
  {
    title: 'ناوگان و خودروها',
    permissions: ['vehicles.view', 'vehicles.manage', 'plate.view'],
  },
  {
    title: 'بازرسی‌ها',
    permissions: ['inspections.view', 'inspections.create'],
  },
  {
    title: 'گزارش‌ها',
    permissions: ['reports.view', 'reports.export'],
  },
  {
    title: 'ارتباطات',
    permissions: ['mail.view'],
  },
  {
    title: 'حراست',
    permissions: [
      'security.view',
      'security.events.manage',
      'security.lines.manage',
      'security.violations.manage',
      'security.review',
    ],
  },
  {
    title: 'مهمانان',
    permissions: ['guest.view', 'guest.entry', 'guest.exit'],
  },
  {
    title: 'مدیریت سامانه',
    permissions: ['admin.users', 'admin.roles', 'admin.logs', 'admin.settings', 'admin.backup'],
  },
];

export const ROLES: {
  id: RoleId;
  label: string;
  description: string;
  tone: 'info' | 'ok' | 'warn' | 'neutral';
}[] = [
  {
    id: 'admin',
    label: 'مدیر سامانه',
    description: 'دسترسی کامل به تمام بخش‌ها، تعریف کاربر و نقش',
    tone: 'info',
  },
  {
    id: 'manager',
    label: 'مدیر ناوگان',
    description: 'مدیریت خودروها، بازرسی‌ها، گزارش‌ها و مشاهده گزارش فعالیت‌ها',
    tone: 'ok',
  },
  {
    id: 'inspector',
    label: 'بازرس خودرو',
    description: 'ثبت بازرسی، جستجوی پلاک و مشاهده سوابق',
    tone: 'warn',
  },
  {
    id: 'viewer',
    label: 'ناظر',
    description: 'دسترسی فقط خواندنی به داشبورد، خودروها و گزارش‌ها',
    tone: 'neutral',
  },
  {
    id: 'guard',
    label: 'کاربر حراست',
    description: 'ثبت تردد کامیون‌ها، مشاهده پرونده پلاک و پیگیری تخلفات',
    tone: 'warn',
  },
];

export const ROLE_LABELS: Record<RoleId, string> = {
  admin: 'مدیر سامانه',
  manager: 'مدیر ناوگان',
  inspector: 'بازرس خودرو',
  viewer: 'ناظر',
  guard: 'کاربر حراست',
};

export const DEFAULT_ROLE_PERMISSIONS: RolePermissions = {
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
  guard: ['security.view', 'security.events.manage', 'security.violations.manage'],
};

/** The admin role always keeps full access so the system can never be locked out. */
export function effectivePermissions(
  roleId: RoleId,
  permissions: RolePermissions,
): Permission[] {
  if (roleId === 'admin') return [...ALL_PERMISSIONS];
  const list = permissions[roleId] ?? DEFAULT_ROLE_PERMISSIONS[roleId] ?? [];
  return list.filter((p) => ALL_PERMISSIONS.includes(p));
}

export function hasPermission(
  roleId: RoleId | undefined,
  permissions: RolePermissions,
  permission: Permission,
): boolean {
  if (!roleId) return false;
  return effectivePermissions(roleId, permissions).includes(permission);
}

export function roleLabel(roleId: RoleId): string {
  return ROLE_LABELS[roleId] ?? roleId;
}
