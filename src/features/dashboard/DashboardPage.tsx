import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { Icon, type IconName } from '../../components/ui/Icon';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { Badge, VehicleStatusBadge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import {
  addDaysKey,
  dateKeyOfIso,
  diffDays,
  eachDayKeys,
  formatDateKey,
  formatDateTime,
  formatMonthDay,
  relativeDayLabel,
} from '../../lib/dates';
import { EQUIPMENT_LABELS, SHIFTS, vehicleSummary, type VehicleSummary } from '../../lib/schedule';
import { toFaDigits } from '../../lib/digits';
import { api } from '../../lib/api';
import type { ActivityAction, SecuritySeverity, SecurityViolation, Vehicle } from '../../types';

const SECURITY_SEVERITY_LABELS: Record<SecuritySeverity, string> = {
  low: 'کم',
  medium: 'متوسط',
  high: 'زیاد',
  critical: 'بحرانی',
};

const SECURITY_SEVERITY_TONES: Record<SecuritySeverity, 'ok' | 'warn' | 'danger' | 'neutral'> = {
  low: 'ok',
  medium: 'warn',
  high: 'danger',
  critical: 'danger',
};

const ACTION_ICONS: Record<ActivityAction, IconName> = {
  'inspection.create': 'clipboard',
  'vehicle.create': 'truck',
  'vehicle.update': 'edit',
  'vehicle.archive': 'close',
  'user.create': 'users',
  'user.update': 'users',
  'role.update': 'shield',
  'auth.login': 'login',
  'auth.logout': 'logout',
  'report.export': 'download',
  'settings.update': 'settings',
  'mail.connect': 'mail',
  'mail.disconnect': 'mail',
  'auth.failed': 'warning',
  'security.event': 'truck',
  'security.violation': 'warning',
  'security.violation.status': 'warning',
  'security.line': 'settings',
  'security.shift': 'clock',
  'vehicle.photo': 'camera',
  'vehicle.import': 'file',
  'security.attachment': 'file',
  'security.vehicle.entry': 'login',
  'security.vehicle.exit': 'logout',
  'security.vehicle.correction': 'warning',
  'security.vehicle.correction.review': 'check',
  'guest.entry': 'login',
  'guest.exit': 'logout',
  'guest.registration.status': 'users',
  'backup.create': 'download',
};

interface Row {
  vehicle: Vehicle;
  summary: VehicleSummary;
}

export function DashboardPage() {
  const { vehicles, inspections, logs, today, can, serverMode } = useApp();
  const [securityAlerts, setSecurityAlerts] = useState<SecurityViolation[]>([]);
  const [mockupOpen, setMockupOpen] = useState(false);

  useEffect(() => {
    if (!serverMode || !can('security.view')) {
      setSecurityAlerts([]);
      return undefined;
    }
    let active = true;
    api.securityAlerts()
      .then((response) => {
        if (active) setSecurityAlerts(response.violations);
      })
      .catch(() => {
        if (active) setSecurityAlerts([]);
      });
    return () => {
      active = false;
    };
  }, [can, serverMode]);

  const rows = useMemo<Row[]>(
    () =>
      vehicles
        .filter((vehicle) => !vehicle.archivedAt)
        .map((vehicle) => ({ vehicle, summary: vehicleSummary(vehicle.id, inspections, today) })),
    [vehicles, inspections, today],
  );

  const inspectedToday = rows.filter((row) => row.summary.inspectedToday);
  const waiting = rows
    .filter((row) => row.vehicle.active && row.summary.isWaiting)
    .sort((a, b) => (a.summary.nextDueDate ?? '').localeCompare(b.summary.nextDueDate ?? ''));
  const defective = rows.filter((row) => row.summary.defects.length > 0);
  const liveVehicles = vehicles.filter((vehicle) => !vehicle.archivedAt);
  const activeCount = liveVehicles.filter((vehicle) => vehicle.active).length;

  const last7 = useMemo(() => {
    const days = eachDayKeys(addDaysKey(today, -6), today);
    return days.map((key) => ({
      key,
      value: inspections.filter((inspection) => dateKeyOfIso(inspection.inspectedAt) === key).length,
    }));
  }, [inspections, today]);

  const maxDay = Math.max(1, ...last7.map((day) => day.value));

  const shiftBreakdown = useMemo(() => {
    const recent = inspections.filter((inspection) => {
      const day = dateKeyOfIso(inspection.inspectedAt);
      return diffDays(today, day) >= 0 && diffDays(today, day) <= 7;
    });
    const shiftCounts = SHIFTS.map((shift) => ({
      ...shift,
      count: recent.filter((inspection) => inspection.shift === shift.value).length,
    }));
    const maxShift = Math.max(1, ...shiftCounts.map((item) => item.count));
    return { shiftCounts, maxShift, total: recent.length };
  }, [inspections, today]);

  const waitingColumns: Column<Row>[] = [
    {
      key: 'plate',
      header: 'پلاک خودرو',
      render: (row) => <PlateBadge plate={row.vehicle.plate} size="sm" />,
    },
    {
      key: 'driver',
      header: 'راننده',
      render: (row) => (
        <div>
          <div className="table__cell-strong">{row.vehicle.driverName}</div>
          <div className="tiny muted truncate">{row.vehicle.ownerName}</div>
        </div>
      ),
    },
    {
      key: 'last',
      header: 'آخرین بازرسی',
      render: (row) =>
        row.summary.lastInspectionDateKey ? (
          <span className="small">{formatDateKey(row.summary.lastInspectionDateKey, 'short')}</span>
        ) : (
          <span className="small muted">بدون سابقه</span>
        ),
    },
    {
      key: 'due',
      header: 'موعد بازرسی',
      render: (row) =>
        row.summary.nextDueDate ? (
          <div>
            <div className="small">{formatDateKey(row.summary.nextDueDate, 'short')}</div>
            <div className="tiny muted">{relativeDayLabel(row.summary.nextDueDate)}</div>
          </div>
        ) : (
          <span className="small muted">—</span>
        ),
    },
    {
      key: 'status',
      header: 'وضعیت',
      render: (row) => <VehicleStatusBadge status={row.summary.status} />,
    },
  ];

  return (
    <>
      <PageHeader
        title="داشبورد پایش ناوگان"
        subtitle={`وضعیت بازرسی ${toFaDigits(liveVehicles.length)} خودروی ثبت‌شده در سامانه`}
        actions={
          <>
            {can('admin.settings') ? (
              <Button variant="outline" icon="dashboard" onClick={() => setMockupOpen(true)}>
                طرح پیشنهادی
              </Button>
            ) : null}
            {can('plate.view') ? (
              <Link to="/plate-search" className="btn btn--outline">
                <Icon name="search" size={16} />
                جستجوی پلاک
              </Link>
            ) : null}
            {can('reports.view') ? (
              <Link to="/reports" className="btn btn--soft">
                <Icon name="chart" size={16} />
                گزارش‌ها
              </Link>
            ) : null}
          </>
        }
      />

      <section className="dash-hero">
        <div>
          <div className="dash-hero__title">برنامه بازرسی امروز</div>
          <div className="dash-hero__text">
            {toFaDigits(waiting.length)} خودرو در انتظار بازرسی دوره‌ای است و {toFaDigits(inspectedToday.length)}{' '}
            خودرو امروز بازرسی شده است. موعد بازرسی بعدی هر خودرو، دقیقاً ۷ روز پس از آخرین بازرسی موفق است.
          </div>
        </div>
        <div className="dash-hero__actions">
          {can('inspections.create') ? (
            <Link to="/inspections/new" className="btn btn--primary">
              <Icon name="plus" size={16} />
              ثبت بازرسی جدید
            </Link>
          ) : null}
          {can('schedule.view') ? (
            <Link to="/schedule" className="btn btn--outline">
              <Icon name="calendar" size={16} />
              برنامه بازرسی‌ها
            </Link>
          ) : null}
        </div>
      </section>

      <section className="grid-4" style={{ marginBottom: 16 }}>
        <StatCard
          label="کل خودروهای ناوگان"
          value={liveVehicles.length}
          hint={`${toFaDigits(activeCount)} خودرو فعال`}
          icon="truck"
          tone="info"
          to={can('vehicles.view') ? '/vehicles' : undefined}
        />
        <StatCard
          label="بازرسی‌شده امروز"
          value={inspectedToday.length}
          hint={`تاریخ امروز: ${formatDateKey(today, 'short')}`}
          icon="clipboard"
          tone="ok"
          to={can('inspections.view') ? '/inspections' : undefined}
        />
        <StatCard
          label="در انتظار بازرسی"
          value={waiting.length}
          hint="رسیده به موعد یا عقب‌افتاده"
          icon="clock"
          tone="warn"
          to={can('schedule.view') ? '/schedule' : undefined}
        />
        <StatCard
          label="تجهیزات معیوب"
          value={defective.length}
          hint="بر اساس آخرین بازرسی ثبت‌شده"
          icon="warning"
          tone="danger"
          to={can('vehicles.view') ? '/vehicles' : undefined}
        />
      </section>

      {serverMode && can('security.view') ? (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card__head">
            <div>
              <div className="card__title">هشدارهای حراست</div>
              <div className="card__sub">تخلف‌های باز نیازمند پیگیری</div>
            </div>
            <div className="flex gap-8">
              <Badge tone={securityAlerts.length ? 'danger' : 'ok'}>{toFaDigits(securityAlerts.length)} باز</Badge>
              <Link to="/security" className="btn btn--ghost btn--sm">مشاهده حراست</Link>
            </div>
          </div>
          <div className="card__body security-alert-list">
            {securityAlerts.length === 0 ? (
              <EmptyState icon="check" title="تخلف بازی برای پیگیری نیست" text="در حال حاضر هشدار باز حراستی ثبت نشده است." />
            ) : securityAlerts.map((item) => (
              <div className="security-alert" key={item.id}>
                <Badge tone={SECURITY_SEVERITY_TONES[item.severity]}>{SECURITY_SEVERITY_LABELS[item.severity]}</Badge>
                <div className="grow"><strong>{item.type} — {item.plate}</strong><div className="small muted">{item.details}</div><div className="tiny faint">{formatDateTime(item.createdAt)} · {item.reportedByName}</div></div>
                <Badge tone="danger">باز</Badge>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid-dash" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card__head">
            <div>
              <div className="card__title">روند بازرسی‌های ۷ روز گذشته</div>
              <div className="card__sub">تعداد بازرسی ثبت‌شده در هر روز</div>
            </div>
            <Badge tone="info">
              مجموع {toFaDigits(last7.reduce((sum, day) => sum + day.value, 0))} بازرسی
            </Badge>
          </div>
          <div className="card__body">
            <div className="barchart">
              {last7.map((day) => (
                <div className="barchart__col" key={day.key}>
                  <div className="barchart__value">{toFaDigits(day.value)}</div>
                  <div className="barchart__track">
                    <div
                      className={['barchart__bar', day.value === 0 ? 'barchart__bar--muted' : '']
                        .filter(Boolean)
                        .join(' ')}
                      style={{ height: `${Math.max(6, (day.value / maxDay) * 100)}%` }}
                    />
                  </div>
                  <div className="barchart__label">{formatMonthDay(day.key)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card__head">
            <div>
              <div className="card__title">توزیع شیفت بازرسی</div>
              <div className="card__sub">۷ روز گذشته</div>
            </div>
          </div>
          <div className="card__body">
            <div className="barlist">
              {shiftBreakdown.shiftCounts.map((shift) => (
                <div className="barlist__row" key={shift.value}>
                  <div className="barlist__meta">
                    <span>
                      {shift.label} <span className="faint tiny">({shift.hours})</span>
                    </span>
                    <span className="strong">{toFaDigits(shift.count)}</span>
                  </div>
                  <div className="barlist__track">
                    <div
                      className="barlist__fill"
                      style={{ width: `${(shift.count / shiftBreakdown.maxShift) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <hr className="divider" />
            <div className="flex between small muted">
              <span>مجموع بازرسی‌های هفته</span>
              <span className="strong" style={{ color: 'var(--navy-800)' }}>
                {toFaDigits(shiftBreakdown.total)}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="grid-dash" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card__head">
            <div>
              <div className="card__title">خودروهای در انتظار بازرسی</div>
              <div className="card__sub">بر اساس نزدیک‌ترین موعد بازرسی</div>
            </div>
            {can('schedule.view') ? (
              <Link to="/schedule" className="btn btn--ghost btn--sm">
                مشاهده همه
              </Link>
            ) : null}
          </div>
          <div className="card__body card__body--tight">
            <DataTable
              columns={waitingColumns}
              rows={waiting.slice(0, 6)}
              keyOf={(row) => row.vehicle.id}
              compact
              empty={
                <EmptyState
                  icon="check"
                  title="همه خودروها بازرسی شده‌اند"
                  text="در حال حاضر هیچ خودروی فعالی در انتظار بازرسی نیست."
                />
              }
            />
          </div>
        </div>

        <div className="card">
          <div className="card__head">
            <div>
              <div className="card__title">آخرین فعالیت‌ها</div>
              <div className="card__sub">ثبت‌شده در گزارش فعالیت سامانه</div>
            </div>
            {can('admin.logs') ? (
              <Link to="/admin/logs" className="btn btn--ghost btn--sm">
                همه فعالیت‌ها
              </Link>
            ) : null}
          </div>
          <div className="card__body">
            <div className="timeline">
              {logs.slice(0, 6).map((log) => (
                <div className="timeline__item" key={log.id}>
                  <div className="timeline__dot">
                    <Icon name={ACTION_ICONS[log.action] ?? 'info'} size={15} />
                  </div>
                  <div className="grow">
                    <div className="timeline__text">{log.description}</div>
                    <div className="timeline__meta">
                      <span>{log.userName}</span>
                      <span>•</span>
                      <span>{formatDateTime(log.at)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">تجهیزات معیوب ناوگان</div>
            <div className="card__sub">خودروهایی که در آخرین بازرسی، تجهیز ناسالم داشته‌اند</div>
          </div>
          <Badge tone={defective.length ? 'danger' : 'ok'}>
            {toFaDigits(defective.length)} خودرو
          </Badge>
        </div>
        <div className="card__body card__body--tight">
          {defective.length === 0 ? (
            <EmptyState
              icon="check"
              title="تجهیز معیوبی ثبت نشده است"
              text="تمام دوربین‌ها، کپسول‌های آتش‌نشانی و چراغ‌ها در آخرین بازرسی سالم گزارش شده‌اند."
            />
          ) : (
            <DataTable
              columns={[
                {
                  key: 'plate',
                  header: 'پلاک',
                  render: (row) => <PlateBadge plate={row.vehicle.plate} size="sm" />,
                },
                {
                  key: 'driver',
                  header: 'راننده',
                  render: (row) => <span className="table__cell-strong">{row.vehicle.driverName}</span>,
                },
                {
                  key: 'defects',
                  header: 'تجهیزات معیوب',
                  render: (row) => (
                    <div className="defect-list">
                      {row.summary.defects.map((key) => (
                        <Badge key={key} tone="danger">
                          {EQUIPMENT_LABELS[key]}
                        </Badge>
                      ))}
                    </div>
                  ),
                },
                {
                  key: 'last',
                  header: 'آخرین بازرسی',
                  render: (row) =>
                    row.summary.lastInspection ? (
                      <span className="small">{formatDateTime(row.summary.lastInspection.inspectedAt)}</span>
                    ) : (
                      <span className="muted">—</span>
                    ),
                },
                {
                  key: 'action',
                  header: '',
                  align: 'end',
                  render: (row) =>
                    can('vehicles.view') ? (
                      <Link to={`/vehicles/${row.vehicle.id}`} className="btn btn--outline btn--sm">
                        پرونده خودرو
                      </Link>
                    ) : null,
                },
              ]}
              rows={defective}
              keyOf={(row) => row.vehicle.id}
              compact
            />
          )}
        </div>
      </section>

      <Modal
        open={mockupOpen}
        title="پیش‌نمایش طرح پیشنهادی داشبورد"
        subtitle="این نمونه صرفاً برای نمایش ظاهر است و اطلاعات آن نمایشی است."
        onClose={() => setMockupOpen(false)}
        size="lg"
      >
        <a href="/dashboard-appearance-mockup.svg" target="_blank" rel="noreferrer">
          <img
            src="/dashboard-appearance-mockup.svg"
            alt="نمونه طرح پیشنهادی داشبورد پایش ناوگان"
            style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 12, border: '1px solid var(--line)' }}
          />
        </a>
      </Modal>
    </>
  );
}
