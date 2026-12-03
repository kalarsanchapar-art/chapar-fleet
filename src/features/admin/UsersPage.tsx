import { useState } from 'react';
import type { User } from '../../types';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { UserFormModal } from './UserFormModal';
import { ROLES, roleLabel } from '../../lib/permissions';
import { formatDateKey, formatDateTime } from '../../lib/dates';
import { toFaDigits } from '../../lib/digits';

export function UsersPage() {
  const { users, currentUser, toggleUserActive, notify } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);

  const columns: Column<User>[] = [
    {
      key: 'name',
      header: 'کارمند',
      render: (user) => (
        <div className="flex gap-6">
          <div className="avatar">{user.fullName.slice(0, 2)}</div>
          <div>
            <div className="table__cell-strong">{user.fullName}</div>
            <div className="tiny muted num">{user.username}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'نقش',
      render: (user) => {
        const role = ROLES.find((item) => item.id === user.roleId);
        return <Badge tone={role?.tone ?? 'neutral'}>{roleLabel(user.roleId)}</Badge>;
      },
    },
    {
      key: 'email',
      header: 'ایمیل سازمانی',
      render: (user) => <span className="small num">{user.email || '—'}</span>,
    },
    {
      key: 'phone',
      header: 'شماره تماس',
      render: (user) => <span className="small">{user.phone || '—'}</span>,
    },
    {
      key: 'status',
      header: 'وضعیت',
      render: (user) => (
        <Badge tone={user.active ? 'ok' : 'neutral'} dot>
          {user.active ? 'فعال' : 'غیرفعال'}
        </Badge>
      ),
    },
    {
      key: 'lastLogin',
      header: 'آخرین ورود',
      render: (user) => (
        <span className="small nowrap">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'بدون سابقه'}</span>
      ),
    },
    {
      key: 'created',
      header: 'تاریخ ایجاد',
      render: (user) => <span className="small nowrap">{formatDateKey(user.createdAt.slice(0, 10), 'short')}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (user) => (
        <div className="table__actions">
          <Button
            size="sm"
            variant="outline"
            icon="edit"
            onClick={() => {
              setEditing(user);
              setModalOpen(true);
            }}
          >
            ویرایش
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const result = toggleUserActive(user.id);
              if (!result.ok) notify(result.message ?? 'عملیات انجام نشد.', 'danger');
              else notify(`حساب کاربری ${user.fullName} ${user.active ? 'غیرفعال' : 'فعال'} شد.`, 'ok');
            }}
            disabled={currentUser?.id === user.id}
          >
            {user.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="کاربران و کارکنان"
        subtitle={`${toFaDigits(users.length)} حساب کاربری — دسترسی‌ها بر اساس نقش تعیین می‌شود`}
        actions={
          <Button
            variant="primary"
            icon="plus"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            ایجاد حساب کاربری
          </Button>
        }
      />

      <div className="notice" style={{ marginBottom: 16 }}>
        <span className="badge badge--info">امنیت</span>
        <div>
          در حالت سرور، گذرواژه‌ها با scrypt هش می‌شوند و هرگز بازیابی نمی‌شوند؛ گذرواژه باید حداقل
          ۸ نویسه و شامل حرف و رقم باشد. ورود با ایمیل یا نام کاربری انجام می‌شود و هر ورود در گزارش
          فعالیت‌ها ثبت می‌شود.
        </div>
      </div>

      <section className="card">
        <DataTable
          columns={columns}
          rows={users}
          keyOf={(user) => user.id}
          compact
          empty={<EmptyState icon="users" title="کاربری ثبت نشده است" />}
        />
        <div className="card__foot">
          <span>{toFaDigits(users.filter((user) => user.active).length)} کاربر فعال</span>
          <span className="tiny muted">آخرین ورود هر کاربر در ستون مربوطه نمایش داده می‌شود</span>
        </div>
      </section>

      <UserFormModal open={modalOpen} user={editing} onClose={() => setModalOpen(false)} />
    </>
  );
}
