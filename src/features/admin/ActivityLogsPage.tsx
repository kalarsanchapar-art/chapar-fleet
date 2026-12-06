import { useMemo, useState } from 'react';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Field, Input, SearchField, Select } from '../../components/ui/Field';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { Badge } from '../../components/ui/Badge';
import { addDaysKey, dateKeyOfIso, formatDateTime } from '../../lib/dates';
import { compactSearch, toFaDigits } from '../../lib/digits';
import { exportToExcel } from '../../lib/export';
import type { ActivityAction, ActivityLog } from '../../types';

const PAGE_SIZE = 15;

const ACTION_LABELS: Record<ActivityAction, string> = {
  'inspection.create': 'ثبت بازرسی',
  'vehicle.create': 'ثبت خودرو',
  'vehicle.update': 'ویرایش خودرو',
  'vehicle.archive': 'حذف خودرو',
  'user.create': 'ایجاد کاربر',
  'user.update': 'ویرایش کاربر',
  'role.update': 'تغییر دسترسی',
  'auth.login': 'ورود به سامانه',
  'auth.logout': 'خروج از سامانه',
  'auth.failed': 'ورود ناموفق',
  'report.export': 'خروجی گزارش',
  'settings.update': 'تغییر تنظیمات',
  'mail.connect': 'اتصال ایمیل سازمانی',
  'mail.disconnect': 'قطع اتصال ایمیل',
  'security.event': 'ثبت تردد حراست',
  'security.violation': 'ثبت تخلف حراست',
  'security.violation.status': 'تغییر وضعیت تخلف',
  'security.line': 'تغییر خط حراست',
  'security.shift': 'تغییر شیفت حراست',
  'vehicle.photo': 'بارگذاری تصویر خودرو',
  'vehicle.import': 'درون‌ریزی خودرو و سوابق',
  'security.attachment': 'بارگذاری پیوست حراست',
  'security.vehicle.entry': 'ثبت ورود خودرو',
  'security.vehicle.exit': 'ثبت خروج خودرو',
  'security.vehicle.correction': 'درخواست اصلاح تردد خودرو',
  'security.vehicle.correction.review': 'بررسی درخواست اصلاح تردد',
  'guest.entry': 'ثبت ورود مهمان',
  'guest.exit': 'ثبت خروج مهمان',
  'guest.registration.status': 'تغییر وضعیت درخواست مهمان',
  'backup.create': 'ساخت نسخه پشتیبان',
};

const ACTION_TONES: Record<ActivityAction, 'ok' | 'info' | 'warn' | 'danger' | 'neutral'> = {
  'inspection.create': 'ok',
  'vehicle.create': 'info',
  'vehicle.update': 'info',
  'vehicle.archive': 'danger',
  'user.create': 'warn',
  'user.update': 'warn',
  'role.update': 'danger',
  'auth.login': 'neutral',
  'auth.logout': 'neutral',
  'auth.failed': 'danger',
  'report.export': 'neutral',
  'settings.update': 'warn',
  'mail.connect': 'info',
  'mail.disconnect': 'warn',
  'security.event': 'info',
  'security.violation': 'danger',
  'security.violation.status': 'warn',
  'security.line': 'warn',
  'security.shift': 'warn',
  'vehicle.photo': 'info',
  'vehicle.import': 'warn',
  'security.attachment': 'info',
  'security.vehicle.entry': 'ok',
  'security.vehicle.exit': 'info',
  'security.vehicle.correction': 'warn',
  'security.vehicle.correction.review': 'warn',
  'guest.entry': 'info',
  'guest.exit': 'ok',
  'guest.registration.status': 'warn',
  'backup.create': 'neutral',
};

export function ActivityLogsPage() {
  const { logs, users, today, logExport, notify } = useApp();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('all');
  const [user, setUser] = useState('all');
  const [from, setFrom] = useState(addDaysKey(today, -30));
  const [to, setTo] = useState(today);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const normalized = compactSearch(query);
    return logs.filter((log) => {
      const day = dateKeyOfIso(log.at);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (action !== 'all' && log.action !== action) return false;
      if (user !== 'all' && log.userId !== user) return false;
      if (!normalized) return true;
      return compactSearch(`${log.description} ${log.userName}`).includes(normalized);
    });
  }, [logs, query, action, user, from, to]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const columns: Column<ActivityLog>[] = [
    {
      key: 'at',
      header: 'تاریخ و ساعت',
      render: (log) => <span className="small nowrap">{formatDateTime(log.at)}</span>,
    },
    {
      key: 'user',
      header: 'کاربر',
      render: (log) => (
        <div className="flex gap-6">
          <div className="avatar avatar--sm">{log.userName.slice(0, 2)}</div>
          <span className="small">{log.userName}</span>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'نوع فعالیت',
      render: (log) => <Badge tone={ACTION_TONES[log.action]}>{ACTION_LABELS[log.action]}</Badge>,
    },
    {
      key: 'description',
      header: 'شرح فعالیت',
      render: (log) => <span className="small">{log.description}</span>,
    },
    {
      key: 'entity',
      header: 'شناسه رکورد',
      align: 'end',
      render: (log) => <span className="tiny num muted">{log.entityId}</span>,
    },
  ];

  const handleExcel = () => {
    exportToExcel(
      'chapar-activity-logs',
      ['تاریخ و ساعت', 'کاربر', 'نوع فعالیت', 'شرح فعالیت'],
      filtered.map((log) => [
        formatDateTime(log.at),
        log.userName,
        ACTION_LABELS[log.action],
        log.description,
      ]),
    );
    logExport(`خروجی اکسل گزارش فعالیت‌ها (${toFaDigits(filtered.length)} رکورد)`);
    notify('فایل اکسل گزارش فعالیت‌ها آماده شد.', 'ok');
  };

  return (
    <>
      <PageHeader
        title="گزارش فعالیت‌های سامانه"
        subtitle="ثبت خودکار تمام اقدامات کاربران برای پیگیری و حسابرسی"
        actions={
          <Button size="sm" icon="download" onClick={handleExcel}>
            خروجی اکسل
          </Button>
        }
      />

      <section className="card">
        <div className="card__body" style={{ paddingBottom: 0 }}>
          <div className="report-filters">
            <Field label="جستجو">
              <SearchField
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="شرح فعالیت یا نام کاربر"
                aria-label="جستجو در فعالیت‌ها"
              />
            </Field>
            <Field label="نوع فعالیت">
              <Select value={action} onChange={(event) => setAction(event.target.value)}>
                <option value="all">همه فعالیت‌ها</option>
                {(Object.keys(ACTION_LABELS) as ActivityAction[]).map((key) => (
                  <option key={key} value={key}>
                    {ACTION_LABELS[key]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="کاربر">
              <Select value={user} onChange={(event) => setUser(event.target.value)}>
                <option value="all">همه کاربران</option>
                {users.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="از تاریخ">
              <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
            <Field label="تا تاریخ">
              <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </Field>
          </div>
        </div>

        <div className="mt-14">
          <DataTable
            columns={columns}
            rows={visible}
            keyOf={(log) => log.id}
            compact
            empty={
              <EmptyState
                icon="list"
                title="فعالیتی با این فیلترها ثبت نشده است"
                text="بازه تاریخ یا فیلترها را تغییر دهید."
              />
            }
          />
        </div>

        <Pagination
          page={safePage}
          pageCount={pageCount}
          total={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          unit="فعالیت"
        />
      </section>
    </>
  );
}
