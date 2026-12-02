import { Fragment } from 'react';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import {
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  ROLES,
  effectivePermissions,
} from '../../lib/permissions';

export function RolesPage() {
  const { rolePermissions, setRolePermission, can, notify } = useApp();
  const editable = can('admin.roles');

  return (
    <>
      <PageHeader
        title="نقش‌ها و سطوح دسترسی"
        subtitle="تعیین دقیق دسترسی هر نقش به بخش‌های سامانه"
      />

      <div className="notice" style={{ marginBottom: 16 }}>
        <Icon name="shield" size={16} />
        <div>
          <div className="notice__title">نقش مدیر سامانه همیشه دسترسی کامل دارد</div>
          <div>
            برای جلوگیری از قفل شدن سامانه، دسترسی‌های نقش «مدیر سامانه» قابل تغییر نیست. سایر نقش‌ها را
            می‌توانید متناسب با ساختار سازمانی تنظیم کنید؛ تغییرات بلافاصله اعمال و در گزارش فعالیت‌ها ثبت
            می‌شود.
          </div>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card__body">
          <div className="grid-4">
            {ROLES.map((role) => (
              <div className="schedule-card" key={role.id}>
                <div className="flex between">
                  <span className="section-title">{role.label}</span>
                  <Badge tone={role.tone}>{`${effectivePermissions(role.id, rolePermissions).length} دسترسی`}</Badge>
                </div>
                <span className="tiny muted">{role.description}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">ماتریس دسترسی‌ها</div>
            <div className="card__sub">
              {editable
                ? 'برای تغییر دسترسی، تیک مربوطه را بردارید یا اضافه کنید.'
                : 'شما مجوز تغییر دسترسی‌ها را ندارید؛ این جدول فقط خواندنی است.'}
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table perm-matrix">
            <thead>
              <tr>
                <th>دسترسی</th>
                {ROLES.map((role) => (
                  <th key={role.id}>{role.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_GROUPS.map((group) => (
                <Fragment key={group.title}>
                  <tr>
                    <td colSpan={ROLES.length + 1} style={{ background: 'var(--bg)', fontWeight: 700 }}>
                      {group.title}
                    </td>
                  </tr>
                  {group.permissions.map((permission) => (
                    <tr key={permission}>
                      <td>{PERMISSION_LABELS[permission]}</td>
                      {ROLES.map((role) => {
                        const isAdmin = role.id === 'admin';
                        const checked = isAdmin
                          ? true
                          : (rolePermissions[role.id] ?? []).includes(permission);
                        const disabled = isAdmin || !editable;
                        return (
                          <td key={role.id}>
                            <label className={['check', disabled ? 'check--locked' : ''].filter(Boolean).join(' ')}>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={disabled}
                                onChange={(event) => {
                                  if (disabled) return;
                                  setRolePermission(role.id, permission, event.target.checked);
                                  notify(
                                    `دسترسی «${PERMISSION_LABELS[permission]}» برای نقش ${role.label} ${
                                      event.target.checked ? 'فعال' : 'غیرفعال'
                                    } شد.`,
                                    'ok',
                                  );
                                }}
                              />
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
