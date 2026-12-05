import { useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import type { Permission } from '../../types';
import { useApp } from '../../state/AppStore';
import { Icon, type IconName } from '../ui/Icon';
import { vehicleSummary } from '../../lib/schedule';
import { toFaDigits } from '../../lib/digits';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** بدون مجوز ← برای همه کاربران واردشده نمایش داده می‌شود */
  permission?: Permission;
  showWaiting?: boolean;
  showMail?: boolean;
  primaryAdminOnly?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'پایش و عملیات',
    items: [
      { to: '/', label: 'داشبورد', icon: 'dashboard', permission: 'dashboard.view' },
      { to: '/vehicles', label: 'خودروهای ناوگان', icon: 'truck', permission: 'vehicles.view' },
      { to: '/inspections/new', label: 'ثبت بازرسی جدید', icon: 'clipboard', permission: 'inspections.create' },
      { to: '/inspections', label: 'سوابق بازرسی', icon: 'history', permission: 'inspections.view' },
      { to: '/plate-search', label: 'جستجوی پلاک', icon: 'search', permission: 'plate.view' },
      { to: '/schedule', label: 'برنامه بازرسی', icon: 'calendar', permission: 'schedule.view', showWaiting: true },
    ],
  },
  {
    title: 'گزارش‌ها و ارتباطات',
    items: [
      { to: '/reports', label: 'گزارش‌ها و خروجی', icon: 'chart', permission: 'reports.view' },
      { to: '/mail', label: 'ایمیل سازمانی', icon: 'mail', permission: 'mail.view', showMail: true },
      { to: '/security', label: 'حراست و تردد', icon: 'shield', permission: 'security.view' },
      { to: '/guest/visits', label: 'ورود و خروج مهمانان', icon: 'users', permission: 'guest.view' },
      { to: '/guest/registrations', label: 'مدیریت مهمانان', icon: 'users', permission: 'guest.registrations.manage' },
    ],
  },
  {
    title: 'مدیریت سامانه',
    items: [
      { to: '/admin/users', label: 'کاربران و کارکنان', icon: 'users', permission: 'admin.users' },
      { to: '/admin/roles', label: 'نقش‌ها و دسترسی‌ها', icon: 'shield', permission: 'admin.roles' },
      { to: '/admin/logs', label: 'گزارش فعالیت‌ها', icon: 'list', permission: 'admin.logs' },
      { to: '/admin/settings', label: 'تنظیمات سامانه', icon: 'settings', permission: 'admin.settings' },
      { to: '/admin/backups', label: 'پشتیبان‌گیری', icon: 'download', permission: 'admin.backup', primaryAdminOnly: true },
      { to: '/admin/confidential-inspections', label: 'سوابق مدیریتی محرمانه', icon: 'shield', primaryAdminOnly: true },
    ],
  },
];

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { can, vehicles, inspections, today, settings, mail, isPrimaryAdmin } = useApp();
  const location = useLocation();

  const waitingCount = useMemo(
    () =>
      vehicles.filter((vehicle) => vehicle.active && vehicleSummary(vehicle.id, inspections, today).isWaiting)
        .length,
    [vehicles, inspections, today],
  );

  const isActive = (to: string): boolean => {
    const path = location.pathname;
    if (to === '/') return path === '/' || path === '';
    if (to === '/inspections/new') return path === '/inspections/new';
    if (to === '/inspections') return path === '/inspections';
    return path === to || path.startsWith(`${to}/`);
  };

  return (
    <aside className={['sidebar', open ? 'sidebar--open' : ''].filter(Boolean).join(' ')}>
      <div className="sidebar__brand">
        <div className="sidebar__logo">
          {settings.logoDataUrl ? <img src={settings.logoDataUrl} alt="" /> : settings.logoLetter}
        </div>
        <div className="grow">
          <div className="sidebar__name">{settings.companyName}</div>
          <div className="sidebar__tag">{settings.systemName}</div>
        </div>
        <button type="button" className="sidebar__close" onClick={onClose} aria-label="بستن منو">
          <Icon name="close" size={18} />
        </button>
      </div>

      <nav className="sidebar__nav" aria-label="منوی اصلی">
        {NAV_GROUPS.map((group) => {
          const visible = group.items.filter(
            (item) => (!item.permission || can(item.permission)) && (!item.primaryAdminOnly || isPrimaryAdmin),
          );
          if (visible.length === 0) return null;
          return (
            <div className="sidebar__group" key={group.title}>
              <div className="sidebar__group-title">{group.title}</div>
              {visible.map((item) => {
                const active = isActive(item.to);
                const badge = item.showMail
                  ? mail.unreadCount
                  : item.showWaiting
                    ? waitingCount
                    : 0;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={['sidebar__link', active ? 'sidebar__link--active' : '']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={onClose}
                  >
                    <Icon name={item.icon} size={17} />
                    <span className="grow">{item.label}</span>
                    {badge > 0 ? <span className="sidebar__badge">{toFaDigits(badge)}</span> : null}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="sidebar__foot">
        <div>نسخه ۱٫۳ — {settings.systemName}</div>
        <div className="mt-8">{settings.companyName}</div>
      </div>
    </aside>
  );
}
