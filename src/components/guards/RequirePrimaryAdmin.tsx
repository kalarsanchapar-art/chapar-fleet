import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../state/AppStore';
import { Icon } from '../ui/Icon';

export function RequirePrimaryAdmin({ children }: { children: ReactNode }) {
  const { isPrimaryAdmin } = useApp();

  if (!isPrimaryAdmin) {
    return (
      <div className="card access-denied">
        <div className="card__body">
          <div className="empty">
            <div className="empty__icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
              <Icon name="shield" size={26} />
            </div>
            <div className="empty__title">این بخش محرمانه است</div>
            <div className="empty__text">فقط مدیر اصلی پیکربندی‌شده می‌تواند سوابق مدیریتی محرمانه را ببیند.</div>
            <Link to="/" className="btn btn--outline btn--sm mt-8">بازگشت</Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
