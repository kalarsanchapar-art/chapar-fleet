import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge, EquipmentStatusBadge, ResultBadge, TypeBadge, VehicleStatusBadge } from '../../components/ui/Badge';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { ProtectedVehiclePhoto } from '../../components/ui/ProtectedVehiclePhoto';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { InspectionDetailModal } from '../inspections/InspectionDetailModal';
import { VehicleFormModal } from './VehicleFormModal';
import { VehicleBarcodeCard } from './VehicleBarcodeCard';
import { formatDateKey, formatDateTime } from '../../lib/dates';
import {
  EQUIPMENT_KEYS,
  EQUIPMENT_LABELS,
  equipmentDefects,
  inspectionsOfVehicle,
  shiftLabel,
  vehicleSummary,
} from '../../lib/schedule';
import { formatPlate } from '../../lib/plates';
import { api } from '../../lib/api';
import { toFaDigits } from '../../lib/digits';
import { exportToExcel, printReport } from '../../lib/export';
import type { Inspection } from '../../types';

export function VehicleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { vehicles, inspections, today, can, logExport, serverMode, notify } = useApp();
  const [detail, setDetail] = useState<Inspection | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [photoUploading, setPhotoUploading] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  const vehicle = vehicles.find((item) => item.id === id);

  if (!vehicle) {
    return (
      <div className="card">
        <EmptyState
          icon="truck"
          title="خودرو یافت نشد"
          text="این خودرو در سامانه ثبت نشده یا حذف شده است."
          action={
            <Link to="/vehicles" className="btn btn--outline btn--sm">
              بازگشت به فهرست خودروها
            </Link>
          }
        />
      </div>
    );
  }

  const summary = vehicleSummary(vehicle.id, inspections, today);
  const history = inspectionsOfVehicle(inspections, vehicle.id);
  const lastInspection = summary.lastInspection;

  const uploadPhoto = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
      notify('تصویر باید JPEG، PNG یا WebP و حداکثر ۸ مگابایت باشد.', 'warn');
      return;
    }
    setPhotoUploading(true);
    try {
      await api.uploadVehiclePhoto(vehicle.id, file);
      setPhotoRevision((value) => value + 1);
      notify('تصویر خودرو روی دیسک پایدار ذخیره شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'بارگذاری تصویر انجام نشد.', 'danger');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleExcel = () => {
    exportToExcel(
      `chapar-inspections-${formatPlate(vehicle.plate)}`,
      ['تاریخ بازرسی', 'شیفت', 'دوربین', 'کپسول', 'چراغ‌ها', 'نتیجه', 'نوع', 'بازرس', 'شروع ضبط', 'پایان ضبط', 'دلیل'],
      history.map((item) => [
        formatDateTime(item.inspectedAt),
        shiftLabel(item.shift),
        EQUIPMENT_LABELS.camera + ': ' + item.camera,
        EQUIPMENT_LABELS.fireExtinguisher + ': ' + item.fireExtinguisher,
        EQUIPMENT_LABELS.lights + ': ' + item.lights,
        item.result === 'passed' ? 'قبول' : 'دارای نقص',
        item.type === 'regular' ? 'دوره‌ای' : 'فوق‌العاده',
        item.inspectorName,
        formatDateKey(item.recordingStart, 'short'),
        formatDateKey(item.recordingEnd, 'short'),
        item.reason || '—',
      ]),
    );
    logExport(`خروجی اکسل تاریخچه بازرسی خودرو ${formatPlate(vehicle.plate)}`);
  };

  const handlePdf = () => {
    printReport({
      title: `کارنامه بازرسی خودرو ${formatPlate(vehicle.plate)}`,
      subtitle: `راننده: ${vehicle.driverName} — مالک: ${vehicle.ownerName}`,
      meta: [
        `شماره اموال دوربین: ${vehicle.cameraAsset}`,
        `شماره اموال ردیاب: ${vehicle.gpsAsset}`,
        `آخرین بازرسی: ${summary.lastInspectionDateKey ? formatDateKey(summary.lastInspectionDateKey) : '—'}`,
        `موعد بازرسی بعدی: ${summary.nextDueDate ? formatDateKey(summary.nextDueDate) : '—'}`,
      ],
      summary: [
        { label: 'کل بازرسی‌ها', value: toFaDigits(summary.totalInspections) },
        { label: 'بازرسی‌های موفق', value: toFaDigits(history.filter((item) => item.result === 'passed').length) },
        { label: 'تجهیزات معیوب فعلی', value: toFaDigits(summary.defects.length) },
      ],
      tableHead: ['تاریخ و ساعت', 'شیفت', 'تجهیزات', 'نتیجه', 'نوع', 'بازرس'],
      tableRows: history.map((item) => [
        formatDateTime(item.inspectedAt),
        shiftLabel(item.shift),
        EQUIPMENT_KEYS.map(
          (key) => `${EQUIPMENT_LABELS[key]}: ${item[key] === 'ok' ? 'سالم' : item[key] === 'faulty' ? 'معیوب' : item[key] === 'missing' ? 'نصب نشده' : 'نامشخص'}`,
        ).join(' | '),
        item.result === 'passed' ? 'قبول' : 'دارای نقص',
        item.type === 'regular' ? 'دوره‌ای' : 'فوق‌العاده',
        item.inspectorName,
      ]),
      footerNote: 'سوابق بازرسی فقط خواندنی است و به‌صورت دائمی در سامانه نگهداری می‌شود.',
    });
    logExport(`خروجی PDF کارنامه بازرسی خودرو ${formatPlate(vehicle.plate)}`);
  };

  const columns: Column<Inspection>[] = [
    {
      key: 'date',
      header: 'تاریخ و ساعت',
      render: (item) => <span className="small nowrap">{formatDateTime(item.inspectedAt)}</span>,
    },
    {
      key: 'shift',
      header: 'شیفت',
      render: (item) => <Badge tone="neutral">{shiftLabel(item.shift)}</Badge>,
    },
    {
      key: 'equipment',
      header: 'وضعیت تجهیزات',
      render: (item) => (
        <div className="status-row">
          {EQUIPMENT_KEYS.map((key) => (
            <span key={key} title={EQUIPMENT_LABELS[key]}>
              <EquipmentStatusBadge status={item[key]} />
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'result',
      header: 'نتیجه',
      render: (item) => <ResultBadge result={item.result} />,
    },
    {
      key: 'type',
      header: 'نوع',
      render: (item) => <TypeBadge type={item.type} />,
    },
    {
      key: 'inspector',
      header: 'بازرس',
      render: (item) => <span className="small">{item.inspectorName}</span>,
    },
    {
      key: 'recording',
      header: 'بازه ضبط دوربین',
      render: (item) => (
        <span className="tiny muted nowrap">
          {formatDateKey(item.recordingStart, 'short')} تا {formatDateKey(item.recordingEnd, 'short')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (item) => (
        <Button size="sm" variant="outline" icon="eye" onClick={() => setDetail(item)}>
          جزئیات
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={`پرونده خودرو ${formatPlate(vehicle.plate)}`}
        subtitle={
          <span className="flex gap-6">
            <Link to="/vehicles" className="text-navy">
              خودروهای ناوگان
            </Link>
            <span className="faint">/</span>
            <span>پرونده خودرو</span>
          </span>
        }
        actions={
          <>
            {can('reports.export') ? (
              <>
                <Button size="sm" icon="download" onClick={handleExcel} disabled={history.length === 0}>
                  اکسل
                </Button>
                <Button size="sm" icon="print" onClick={handlePdf} disabled={history.length === 0}>
                  PDF
                </Button>
              </>
            ) : null}
            {can('vehicles.manage') && serverMode ? (
              <>
                <Button size="sm" variant="outline" icon="camera" onClick={() => photoInput.current?.click()} disabled={photoUploading}>
                  {photoUploading ? 'در حال بارگذاری…' : 'بارگذاری تصویر'}
                </Button>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadPhoto(file);
                    event.target.value = '';
                  }}
                />
              </>
            ) : null}
            {can('vehicles.manage') ? (
              <Button size="sm" icon="edit" onClick={() => setEditOpen(true)}>
                ویرایش
              </Button>
            ) : null}
            {can('inspections.create') ? (
              <Link to={`/inspections/new?vehicle=${vehicle.id}`} className="btn btn--primary">
                ثبت بازرسی
              </Link>
            ) : null}
          </>
        }
      />

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card__body">
          <div className="vehicle-head">
            <ProtectedVehiclePhoto vehicleId={vehicle.id} refreshKey={photoRevision} />
            <PlateBadge plate={vehicle.plate} size="lg" />
            <div className="grow">
              <div className="vehicle-head__title">{vehicle.driverName}</div>
              <div className="small muted">مالک: {vehicle.ownerName}</div>
            </div>
            <div className="flex gap-6 wrap">
              <VehicleStatusBadge status={summary.status} />
              <Badge tone={vehicle.active ? 'ok' : 'neutral'}>
                {vehicle.active ? 'فعال در چرخه بازرسی' : 'غیرفعال'}
              </Badge>
            </div>
          </div>

          <hr className="divider" />

          <div className="kv">
            <div className="kv__item">
              <span className="kv__label">شماره اموال دوربین</span>
              <span className="kv__value num">{vehicle.cameraAsset}</span>
            </div>
            <div className="kv__item">
              <span className="kv__label">شماره اموال ردیاب GPS</span>
              <span className="kv__value num">{vehicle.gpsAsset || 'ثبت نشده'}</span>
            </div>
            <div className="kv__item">
              <span className="kv__label">تاریخ ثبت در سامانه</span>
              <span className="kv__value">{formatDateKey(vehicle.createdAt.slice(0, 10))}</span>
            </div>
            <div className="kv__item">
              <span className="kv__label">ثبت‌کننده</span>
              <span className="kv__value">{vehicle.createdBy}</span>
            </div>
            {vehicle.notes ? (
              <div className="kv__item" style={{ gridColumn: '1 / -1' }}>
                <span className="kv__label">توضیحات</span>
                <span className="kv__value">{vehicle.notes}</span>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <VehicleBarcodeCard vehicle={vehicle} />

      <section className="grid-4" style={{ marginBottom: 16 }}>
        <StatCard
          label="آخرین بازرسی"
          value={summary.lastInspectionDateKey ? formatDateKey(summary.lastInspectionDateKey, 'short') : '—'}
          hint={lastInspection ? lastInspection.inspectorName : 'بازرسی ثبت نشده'}
          icon="history"
          tone="info"
        />
        <StatCard
          label="موعد بازرسی بعدی"
          value={summary.nextDueDate ? formatDateKey(summary.nextDueDate, 'short') : '—'}
          hint="۷ روز پس از آخرین بازرسی موفق"
          icon="calendar"
          tone={summary.daysUntilDue !== null && summary.daysUntilDue <= 0 ? 'warn' : 'ok'}
        />
        <StatCard
          label="تعداد کل بازرسی‌ها"
          value={summary.totalInspections}
          hint="سوابق دائمی و غیرقابل حذف"
          icon="clipboard"
          tone="ok"
        />
        <StatCard
          label="تجهیزات معیوب فعلی"
          value={summary.defects.length}
          hint={
            summary.defects.length > 0
              ? summary.defects.map((key) => EQUIPMENT_LABELS[key]).join('، ')
              : 'همه تجهیزات سالم'
          }
          icon="warning"
          tone={summary.defects.length > 0 ? 'danger' : 'ok'}
        />
      </section>

      {lastInspection ? (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card__head">
            <div>
              <div className="card__title">وضعیت تجهیزات در آخرین بازرسی</div>
              <div className="card__sub">{formatDateTime(lastInspection.inspectedAt)}</div>
            </div>
            <ResultBadge result={lastInspection.result} />
          </div>
          <div className="card__body">
            <div className="equipment-grid">
              {EQUIPMENT_KEYS.map((key) => (
                <div className="equipment-item" key={key}>
                  <div className="equipment-item__head">{EQUIPMENT_LABELS[key]}</div>
                  <div>
                    <EquipmentStatusBadge status={lastInspection[key]} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">تاریخچه کامل بازرسی‌ها</div>
            <div className="card__sub">
              {toFaDigits(history.length)} سابقه ثبت‌شده — سوابق هرگز حذف یا بازنویسی نمی‌شوند
            </div>
          </div>
        </div>
        <div className="card__body card__body--tight">
          <DataTable
            columns={columns}
            rows={history}
            keyOf={(item) => item.id}
            compact
            empty={
              <EmptyState
                icon="clipboard"
                title="هنوز بازرسی‌ای برای این خودرو ثبت نشده است"
                text="نخستین بازرسی دوره‌ای را از دکمه «ثبت بازرسی» آغاز کنید."
                action={
                  can('inspections.create') ? (
                    <Link to={`/inspections/new?vehicle=${vehicle.id}`} className="btn btn--primary btn--sm">
                      ثبت بازرسی
                    </Link>
                  ) : undefined
                }
              />
            }
          />
        </div>
      </section>

      <InspectionDetailModal inspection={detail} onClose={() => setDetail(null)} />
      <VehicleFormModal open={editOpen} vehicle={vehicle} onClose={() => setEditOpen(false)} />
    </>
  );
}
