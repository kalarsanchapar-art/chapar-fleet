import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Vehicle } from '../../types';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Field, SearchField, Select } from '../../components/ui/Field';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { Badge, VehicleStatusBadge } from '../../components/ui/Badge';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { VehicleFormModal } from './VehicleFormModal';
import { formatDateKey } from '../../lib/dates';
import { formatPlate, plateMatchesVehicle } from '../../lib/plates';
import { compactSearch } from '../../lib/digits';
import { EQUIPMENT_LABELS, vehicleSummary, VEHICLE_STATUS_META, type VehicleSummary } from '../../lib/schedule';
import { exportToExcel, printReport } from '../../lib/export';
import { toFaDigits } from '../../lib/digits';
import { VehicleImportModal } from './VehicleImportModal';
import { api } from '../../lib/api';
import type { GuestVisit } from '../../types';
import { formatTehranDate, formatTehranTime, guestPlateLabel } from '../../lib/guest';

const PAGE_SIZE = 10;

interface Row {
  vehicle: Vehicle;
  summary: VehicleSummary;
}

type StatusFilter = 'all' | 'ok' | 'due' | 'overdue' | 'defective' | 'never' | 'inactive' | 'archived';
type SortKey = 'default' | 'due' | 'driver';

export function VehiclesPage() {
  const { vehicles, inspections, today, can, logExport, notify, archiveVehicle, restoreVehicle, isPrimaryAdmin, serverMode, refreshData } = useApp();
  const [params, setParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortKey>('default');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Vehicle | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [guestInside, setGuestInside] = useState<GuestVisit[]>([]);

  /* خودروهای مهمان داخل محوطه؛ جدا از ناوگان سازمانی و فقط برای کاربران دارای مجوز گزارش مهمانان. */
  useEffect(() => {
    if (!serverMode || !can('guest.view')) return undefined;
    let active = true;
    api
      .guestVisits({ status: 'inside', page: 1, pageSize: 200 })
      .then((response) => {
        if (active) setGuestInside(response.visits);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [serverMode, can]);

  const registerParam = params.get('register');
  const plateParam = params.get('plate') ?? '';

  useEffect(() => {
    if (registerParam) {
      setEditing(null);
      setModalOpen(true);
    }
  }, [registerParam]);

  useEffect(() => {
    setPage(1);
  }, [query, status, sort]);

  const rows = useMemo<Row[]>(
    () =>
      vehicles.map((vehicle) => ({
        vehicle,
        summary: vehicleSummary(vehicle.id, inspections, today),
      })),
    [vehicles, inspections, today],
  );

  const filtered = useMemo(() => {
    const normalized = compactSearch(query);
    const searched = rows.filter((row) => {
      if (!normalized) return true;
      const { vehicle } = row;
      if (plateMatchesVehicle(vehicle.plate, query)) return true;
      /* جستجو با شناسه بارکد اختصاصی خودرو (نسخه ۲٫۰) */
      if (vehicle.barcode && compactSearch(vehicle.barcode).includes(normalized)) return true;
      return compactSearch(
        `${vehicle.driverName} ${vehicle.ownerName} ${vehicle.cameraAsset} ${vehicle.gpsAsset}`,
      ).includes(normalized);
    });

    const filteredByStatus = searched.filter((row) => {
      if (status === 'archived') return Boolean(row.vehicle.archivedAt);
      // خودروهای حذف‌شده فقط در فیلتر «بایگانی» دیده می‌شوند.
      if (row.vehicle.archivedAt) return false;
      if (status === 'all') return true;
      if (status === 'inactive') return !row.vehicle.active;
      if (!row.vehicle.active) return false;
      if (status === 'defective') return row.summary.defects.length > 0;
      return row.summary.status === status;
    });

    if (sort === 'due') {
      return [...filteredByStatus].sort((a, b) =>
        (a.summary.nextDueDate ?? '9999').localeCompare(b.summary.nextDueDate ?? '9999'),
      );
    }
    if (sort === 'driver') {
      return [...filteredByStatus].sort((a, b) => a.vehicle.driverName.localeCompare(b.vehicle.driverName, 'fa'));
    }
    return filteredByStatus;
  }, [rows, query, status, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    if (registerParam) {
      const next = new URLSearchParams(params);
      next.delete('register');
      next.delete('plate');
      setParams(next, { replace: true });
    }
  };

  const exportRows = () =>
    filtered.map((row) => [
      formatPlate(row.vehicle.plate),
      row.vehicle.driverName,
      row.vehicle.ownerName,
      row.vehicle.cameraAsset,
      row.vehicle.gpsAsset,
      row.summary.lastInspectionDateKey ? formatDateKey(row.summary.lastInspectionDateKey, 'short') : '—',
      row.summary.nextDueDate ? formatDateKey(row.summary.nextDueDate, 'short') : '—',
      VEHICLE_STATUS_META[row.summary.status].label,
      row.vehicle.active ? 'فعال' : 'غیرفعال',
    ]);

  const HEADERS = [
    'پلاک',
    'راننده',
    'مالک',
    'شماره اموال دوربین',
    'شماره اموال ردیاب',
    'آخرین بازرسی',
    'موعد بازرسی بعدی',
    'وضعیت',
    'وضعیت خودرو',
  ];

  const handleExcel = () => {
    exportToExcel('chapar-vehicles', HEADERS, exportRows());
    logExport('خروجی اکسل فهرست خودروهای ناوگان');
    notify('فایل اکسل فهرست خودروها آماده شد.', 'ok');
  };

  const handlePdf = () => {
    printReport({
      title: 'فهرست خودروهای ناوگان',
      subtitle: `تعداد ${toFaDigits(filtered.length)} خودرو`,
      meta: [`تاریخ گزارش: ${formatDateKey(today)}`, `فیلتر وضعیت: ${status === 'all' ? 'همه' : 'اعمال‌شده'}`],
      tableHead: HEADERS,
      tableRows: exportRows(),
    });
    logExport('خروجی PDF فهرست خودروهای ناوگان');
  };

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
      key: 'assets',
      header: 'شماره اموال',
      render: (row) => (
        <div className="tiny">
          <div>
            <span className="muted">دوربین: </span>
            <span className="num">{row.vehicle.cameraAsset}</span>
          </div>
          <div>
            <span className="muted">ردیاب: </span>
            <span className="num">{row.vehicle.gpsAsset || 'ثبت نشده'}</span>
          </div>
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
      header: 'موعد بعدی',
      render: (row) =>
        row.summary.nextDueDate ? (
          <span className="small nowrap">{formatDateKey(row.summary.nextDueDate, 'short')}</span>
        ) : (
          <span className="small muted">—</span>
        ),
    },
    {
      key: 'status',
      header: 'وضعیت بازرسی',
      render: (row) => (
        <div className="flex-col" style={{ gap: 4 }}>
          <VehicleStatusBadge status={row.summary.status} />
          {row.summary.defects.length > 0 ? (
            <span className="tiny text-danger">
              {row.summary.defects.map((key) => EQUIPMENT_LABELS[key]).join('، ')}
            </span>
          ) : null}
          {!row.vehicle.active ? <span className="tiny muted">خارج از چرخه بازرسی</span> : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (row) => (
        <div className="table__actions">
          <Link to={`/vehicles/${row.vehicle.id}`} className="btn btn--outline btn--sm">
            پرونده
          </Link>
          {can('vehicles.manage') ? (
            row.vehicle.archivedAt ? (
              <Button
                size="sm"
                variant="outline"
                icon="history"
                onClick={(event) => {
                  event.stopPropagation();
                  const result = restoreVehicle(row.vehicle.id);
                  if (!result.ok) notify(result.message ?? 'بازگرداندن انجام نشد.', 'danger');
                  else notify('خودرو به فهرست ناوگان بازگشت.', 'ok');
                }}
              >
                بازگرداندن
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="edit"
                  onClick={(event) => {
                    event.stopPropagation();
                    setEditing(row.vehicle);
                    setModalOpen(true);
                  }}
                >
                  ویرایش
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="close"
                  onClick={(event) => {
                    event.stopPropagation();
                    setPendingDelete(row.vehicle);
                  }}
                  aria-label="حذف خودرو"
                >
                  حذف
                </Button>
              </>
            )
          ) : null}
        </div>
      ),
    },
  ];

  const guestColumns: Column<GuestVisit>[] = [
    {
      key: 'plate',
      header: 'پلاک خودرو',
      render: (visit) => <span className="num small">{guestPlateLabel(visit)}</span>,
    },
    {
      key: 'name',
      header: 'نام و نام خانوادگی صاحب خودرو',
      render: (visit) => <span className="table__cell-strong">{visit.fullName}</span>,
    },
    {
      key: 'date',
      header: 'تاریخ ورود',
      render: (visit) => <span className="small nowrap">{formatTehranDate(visit.entryAt, 'short')}</span>,
    },
    {
      key: 'time',
      header: 'ساعت ورود',
      render: (visit) => <span className="small nowrap">{formatTehranTime(visit.entryAt)}</span>,
    },
    {
      key: 'presence',
      header: 'وضعیت حضور',
      render: () => (
        <Badge tone="ok" dot>
          داخل مجموعه
        </Badge>
      ),
    },
    {
      key: 'type',
      header: 'نوع خودرو',
      render: () => <Badge tone="warn">مهمان</Badge>,
    },
  ];

  const archivedCount = vehicles.filter((vehicle) => vehicle.archivedAt).length;
  const liveVehicles = vehicles.filter((vehicle) => !vehicle.archivedAt);
  const activeCount = liveVehicles.filter((vehicle) => vehicle.active).length;

  return (
    <>
      <PageHeader
        title="خودروهای ناوگان"
        subtitle={`${toFaDigits(liveVehicles.length)} خودرو ثبت شده — ${toFaDigits(activeCount)} خودرو فعال در چرخه بازرسی${
          archivedCount > 0 ? ` — ${toFaDigits(archivedCount)} حذف‌شده` : ''
        }`}
        actions={
          <>
            {serverMode && isPrimaryAdmin ? (
              <Button size="sm" icon="file" onClick={() => setImportOpen(true)}>
                درون‌ریزی اکسل
              </Button>
            ) : null}
            {can('reports.export') ? (
              <>
                <Button size="sm" icon="download" onClick={handleExcel}>
                  اکسل
                </Button>
                <Button size="sm" icon="print" onClick={handlePdf}>
                  PDF
                </Button>
              </>
            ) : null}
            {can('vehicles.manage') ? (
              <Button
                variant="primary"
                icon="plus"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
              >
                ثبت خودرو جدید
              </Button>
            ) : null}
          </>
        }
      />

      <section className="card">
        <div className="toolbar">
          <div className="toolbar__search">
            <SearchField
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="جستجو: پلاک، راننده، مالک، شماره اموال یا شناسه بارکد"
              aria-label="جستجوی خودرو"
            />
          </div>

          <Field className="toolbar__select">
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
              aria-label="فیلتر وضعیت"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="ok">وضعیت مطلوب</option>
              <option value="due">موعد بازرسی امروز</option>
              <option value="overdue">بازرسی عقب‌افتاده</option>
              <option value="defective">تجهیزات معیوب</option>
              <option value="never">بدون بازرسی</option>
              <option value="inactive">خودروهای غیرفعال</option>
              <option value="archived">حذف‌شده‌ها (بایگانی)</option>
            </Select>
          </Field>

          <Field className="toolbar__select">
            <Select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              aria-label="ترتیب نمایش"
            >
              <option value="default">ترتیب پیش‌فرض</option>
              <option value="due">نزدیک‌ترین موعد بازرسی</option>
              <option value="driver">نام راننده</option>
            </Select>
          </Field>

          <span className="small muted grow" style={{ textAlign: 'end' }}>
            {toFaDigits(filtered.length)} خودرو یافت شد
          </span>
        </div>

        <DataTable
          columns={columns}
          rows={visible}
          keyOf={(row) => row.vehicle.id}
          empty={
            <EmptyState
              icon="truck"
              title="خودرویی با این مشخصات یافت نشد"
              text="عبارت جستجو یا فیلترها را تغییر دهید، یا خودروی جدیدی ثبت کنید."
              action={
                can('vehicles.manage') ? (
                  <Button
                    variant="primary"
                    size="sm"
                    icon="plus"
                    onClick={() => {
                      setEditing(null);
                      setModalOpen(true);
                    }}
                  >
                    ثبت خودرو جدید
                  </Button>
                ) : undefined
              }
            />
          }
        />

        <Pagination
          page={safePage}
          pageCount={pageCount}
          total={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          unit="خودرو"
        />
      </section>

      <Modal
        open={Boolean(pendingDelete)}
        title="حذف خودرو از ناوگان"
        subtitle="این خودرو از فهرست کاری خارج می‌شود، اما همه سوابق بازرسی آن برای همیشه می‌ماند."
        onClose={() => setPendingDelete(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingDelete(null)}>
              انصراف
            </Button>
            <Button
              variant="danger"
              icon="close"
              onClick={() => {
                if (!pendingDelete) return;
                const result = archiveVehicle(pendingDelete.id);
                if (!result.ok) {
                  notify(result.message ?? 'حذف خودرو انجام نشد.', 'danger');
                  return;
                }
                notify('خودرو از فهرست ناوگان حذف شد؛ سوابق بازرسی آن حفظ شد.', 'ok');
                setPendingDelete(null);
              }}
            >
              حذف خودرو
            </Button>
          </>
        }
      >
        {pendingDelete ? (
          <div className="flex-col" style={{ gap: 12 }}>
            <PlateBadge plate={pendingDelete.plate} size="md" />
            <div className="small">
              راننده: <span className="strong">{pendingDelete.driverName}</span>
              <br />
              مالک: {pendingDelete.ownerName}
            </div>
            <div className="notice notice--warn">
              <span>
                این خودرو از فهرست ناوگان و داشبورد حذف می‌شود ولی داده‌ها پاک نمی‌شوند. هر زمان لازم
                شد، از فیلتر «حذف‌شده‌ها (بایگانی)» می‌توانید آن را بازگردانید.
              </span>
            </div>
          </div>
        ) : null}
      </Modal>

      <VehicleFormModal
        open={modalOpen}
        vehicle={editing}
        initialPlateText={plateParam}
        onClose={closeModal}
      />
      <VehicleImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={async (result) => {
          await refreshData().catch(() => undefined);
          notify(`درون‌ریزی: ${toFaDigits(result.inspectionsCreated)} سابقه ثبت شد؛ ${toFaDigits(result.duplicateInspectionsSkipped)} تکراری و ${toFaDigits(result.unknownVehiclesSkipped)} پلاک ناشناخته بدون ساخت کنار گذاشته شد.`, 'ok');
        }}
      />

      {serverMode && can('guest.view') ? (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="card__head">
            <div>
              <div className="card__title">خودروهای مهمان</div>
              <div className="card__sub">
                خودروهایی که با فرم ثبت ورود مهمان وارد شده‌اند و هنوز خارج نشده‌اند؛ جدا از خودروهای ناوگان
              </div>
            </div>
            <Badge tone="info">{toFaDigits(guestInside.length)} خودرو</Badge>
          </div>
          <DataTable
            columns={guestColumns}
            rows={guestInside}
            keyOf={(visit) => visit.id}
            compact
            empty={<EmptyState icon="truck" title="خودروی مهمانی در محوطه حضور ندارد" />}
          />
        </section>
      ) : null}
    </>
  );
}
