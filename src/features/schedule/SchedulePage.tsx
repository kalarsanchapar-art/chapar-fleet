import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Vehicle } from '../../types';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { VehicleStatusBadge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { formatDateKey, relativeDayLabel } from '../../lib/dates';
import { vehicleSummary, type VehicleSummary } from '../../lib/schedule';
import { toFaDigits } from '../../lib/digits';

interface Row {
  vehicle: Vehicle;
  summary: VehicleSummary;
}

type TabId = 'waiting' | 'upcoming' | 'today';

export function SchedulePage() {
  const { vehicles, inspections, today, can } = useApp();
  const [tab, setTab] = useState<TabId>('waiting');

  const rows = useMemo<Row[]>(
    () =>
      vehicles
        .filter((vehicle) => vehicle.active)
        .map((vehicle) => ({ vehicle, summary: vehicleSummary(vehicle.id, inspections, today) })),
    [vehicles, inspections, today],
  );

  const waiting = useMemo(
    () =>
      rows
        .filter((row) => row.summary.isWaiting)
        .sort((a, b) => (a.summary.nextDueDate ?? '').localeCompare(b.summary.nextDueDate ?? '')),
    [rows],
  );

  const upcoming = useMemo(
    () =>
      rows
        .filter(
          (row) =>
            !row.summary.isWaiting &&
            row.summary.daysUntilDue !== null &&
            row.summary.daysUntilDue >= 1 &&
            row.summary.daysUntilDue <= 14,
        )
        .sort((a, b) => (a.summary.nextDueDate ?? '').localeCompare(b.summary.nextDueDate ?? '')),
    [rows],
  );

  const todayDone = useMemo(
    () =>
      rows
        .filter((row) => row.summary.inspectedToday)
        .sort((a, b) =>
          (b.summary.lastInspection?.inspectedAt ?? '').localeCompare(
            a.summary.lastInspection?.inspectedAt ?? '',
          ),
        ),
    [rows],
  );

  const activeList = tab === 'waiting' ? waiting : tab === 'upcoming' ? upcoming : todayDone;

  const columns: Column<Row>[] = [
    {
      key: 'plate',
      header: 'پلاک خودرو',
      render: (row) => <PlateBadge plate={row.vehicle.plate} size="sm" />,
    },
    {
      key: 'driver',
      header: 'راننده و مالک',
      render: (row) => (
        <div>
          <div className="table__cell-strong">{row.vehicle.driverName}</div>
          <div className="tiny muted">{row.vehicle.ownerName}</div>
        </div>
      ),
    },
    {
      key: 'last',
      header: 'آخرین بازرسی',
      render: (row) =>
        row.summary.lastInspectionDateKey ? (
          <span className="small nowrap">{formatDateKey(row.summary.lastInspectionDateKey, 'short')}</span>
        ) : (
          <span className="small muted">بدون سابقه</span>
        ),
    },
    {
      key: 'next',
      header: 'موعد بازرسی',
      render: (row) =>
        row.summary.nextDueDate ? (
          <div>
            <div className="small nowrap">{formatDateKey(row.summary.nextDueDate, 'short')}</div>
            <div
              className={[
                'tiny',
                row.summary.daysUntilDue !== null && row.summary.daysUntilDue < 0 ? 'text-danger' : 'muted',
              ].join(' ')}
            >
              {relativeDayLabel(row.summary.nextDueDate)}
            </div>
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
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (row) => (
        <div className="table__actions">
          {can('inspections.create') ? (
            <Link to={`/inspections/new?vehicle=${row.vehicle.id}`} className="btn btn--primary btn--sm">
              ثبت بازرسی
            </Link>
          ) : null}
          {can('vehicles.view') ? (
            <Link to={`/vehicles/${row.vehicle.id}`} className="btn btn--ghost btn--sm">
              پرونده
            </Link>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="برنامه بازرسی ناوگان"
        subtitle="اولویت‌بندی بازرسی‌ها بر اساس قاعده بازرسی دوره‌ای ۷ روزه"
      />

      <div className="notice mt-8" style={{ marginBottom: 16 }}>
        <Icon name="info" size={16} />
        <div>
          <div className="notice__title">مبنای محاسبه موعد بازرسی</div>
          <div>
            موعد بازرسی بعدی هر خودرو، دقیقاً هفت روز پس از آخرین بازرسی موفق (بدون نقص تجهیزات) محاسبه
            می‌شود. بازرسی‌های دارای نقص، خودرو را در فهرست تجهیزات معیوب قرار می‌دهند و موعد بازرسی تغییر
            نمی‌کند.
          </div>
        </div>
      </div>

      <section className="card">
        <div style={{ padding: '0 18px' }}>
          <Tabs
            value={tab}
            onChange={(value) => setTab(value as TabId)}
            tabs={[
              { id: 'waiting', label: 'در انتظار بازرسی', count: waiting.length },
              { id: 'upcoming', label: 'بازرسی‌های پیش‌رو (۱۴ روز)', count: upcoming.length },
              { id: 'today', label: 'انجام‌شده امروز', count: todayDone.length },
            ]}
          />
        </div>

        <DataTable
          columns={columns}
          rows={activeList}
          keyOf={(row) => row.vehicle.id}
          compact
          empty={
            <EmptyState
              icon="check"
              title={tab === 'waiting' ? 'خودرویی در انتظار بازرسی نیست' : 'موردی برای نمایش وجود ندارد'}
              text={
                tab === 'waiting'
                  ? 'همه خودروهای فعال در بازه مجاز خود هستند. برنامه روزهای آینده را در تب «بازرسی‌های پیش‌رو» ببینید.'
                  : 'در این بازه هیچ خودرویی یافت نشد.'
              }
            />
          }
        />

        <div className="card__foot">
          <span>{toFaDigits(activeList.length)} خودرو در این فهرست</span>
          <span className="tiny muted">آخرین به‌روزرسانی: امروز</span>
        </div>
      </section>
    </>
  );
}
