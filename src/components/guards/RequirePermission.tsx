import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Permission } from '../../types';
import { useApp } from '../../state/AppStore';
import { Icon } from '../ui/Icon';
import { PERMISSION_LABELS } from '../../lib/permissions';

export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const { can } = useApp();

  if (!can(permission)) {
    return (
      <div className="card access-denied">
        <div className="card__body">
          <div className="empty">
            <div className="empty__icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
              <Icon name="shield" size={26} />
            </div>
            <div className="empty__title">دسترسی به این بخش مجاز نیست</div>
            <div className="empty__text">
              برای مشاهده این صفحه به مجوز «{PERMISSION_LABELS[permission]}» نیاز دارید. در صورت نیاز با
              مدیر سامانه تماس بگیرید.
            </div>
            <Link to="/" className="btn btn--outline btn--sm mt-8">
              بازگشت به داشبورد
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
