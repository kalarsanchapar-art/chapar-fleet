import { useMemo, useState } from 'react';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Field, Input, SearchField, Select } from '../../components/ui/Field';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { Badge, EquipmentStatusBadge, ResultBadge, TypeBadge } from '../../components/ui/Badge';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { InspectionDetailModal } from './InspectionDetailModal';
import { addDaysKey, dateKeyOfIso, formatDateTime } from '../../lib/dates';
import { EQUIPMENT_KEYS, EQUIPMENT_LABELS, shiftLabel } from '../../lib/schedule';
import { compactSearch, toFaDigits } from '../../lib/digits';
import { exportToExcel, printReport } from '../../lib/export';
import type { Inspection } from '../../types';

const PAGE_SIZE = 12;

export function InspectionsPage() {
  const { inspections, vehicles, today, can, logExport, notify } = useApp();

  const [query, setQuery] = useState('');
  const [from, setFrom] = useState(addDaysKey(today, -30));
  const [to, setTo] = useState(today);
  const [shift, setShift] = useState('all');
  const [result, setResult] = useState('all');
  const [type, setType] = useState('all');
  const [inspector, setInspector] = useState('all');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<Inspection | null>(null);

  const vehicleById = useMemo(() => {
    const map = new Map<string, (typeof vehicles)[number]>();
    vehicles.forEach((vehicle) => map.set(vehicle.id, vehicle));
    return map;
  }, [vehicles]);

  const inspectors = useMemo(() => {
    const names = new Set<string>();
    inspections.forEach((item) => names.add(item.inspectorName));
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [inspections]);

  const filtered = useMemo(() => {
    const normalized = compactSearch(query);
    return inspections.filter((item) => {
      const day = dateKeyOfIso(item.inspectedAt);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (shift !== 'all' && item.shift !== shift) return false;
      if (result !== 'all' && item.result !== result) return false;
      if (type !== 'all' && item.type !== type) return false;
      if (inspector !== 'all' && item.inspectorName !== inspector) return false;
      if (!normalized) return true;
      const vehicle = vehicleById.get(item.vehicleId);
      const haystack = compactSearch(
        `${vehicle?.driverName ?? ''} ${vehicle?.ownerName ?? ''} ${item.inspectorName} ${item.plateSnapshot} ${
          vehicle?.cameraAsset ?? ''
        } ${vehicle?.gpsAsset ?? ''}`,
      );
      if (haystack.includes(normalized)) return true;
      const plateDigits = compactSearch(`${vehicle?.plate.left ?? ''}${vehicle?.plate.right ?? ''}`);
      return Boolean(normalized.replace(/\s/g, '').length >= 2 && plateDigits.includes(normalized.replace(/\s/g, '')));
    });
  }, [inspections, from, to, shift, result, type, inspector, query, vehicleById]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const exportHeaders = [
    'تاریخ و ساعت',
    'پلاک',
    'راننده',
    'شیفت',
    'دوربین',
    'ردیاب',
    'کپسول',
    'چراغ‌ها',
    'نتیجه',
    'نوع',
    'بازرس',
    'شروع ضبط',
    'پایان ضبط',
    'دلیل',
  ];

  const exportRows = () =>
    filtered.map((item) => {
      const vehicle = vehicleById.get(item.vehicleId);
      return [
        formatDateTime(item.inspectedAt),
        item.plateSnapshot,
        vehicle?.driverName ?? item.driverSnapshot,
        shiftLabel(item.shift),
        EQUIPMENT_LABELS.camera + ': ' + item.camera,
        EQUIPMENT_LABELS.gps + ': ' + item.gps,
        EQUIPMENT_LABELS.fireExtinguisher + ': ' + item.fireExtinguisher,
        EQUIPMENT_LABELS.lights + ': ' + item.lights,
        item.result === 'passed' ? 'قبول' : 'دارای نقص',
        item.type === 'regular' ? 'دوره‌ای' : 'فوق‌العاده',
        item.inspectorName,
        item.recordingStart,
        item.recordingEnd,
        item.reason || '—',
      ];
    });

  const handleExcel = () => {
    exportToExcel('chapar-inspections', exportHeaders, exportRows());
    logExport(`خروجی اکسل سوابق بازرسی (${toFaDigits(filtered.length)} سابقه)`);
    notify('فایل اکسل سوابق بازرسی آماده شد.', 'ok');
  };

  const handlePdf = () => {
    printReport({
      title: 'گزارش سوابق بازرسی خودروها',
      subtitle: `بازه گزارش: ${from} تا ${to}`,
      meta: [`تعداد سوابق: ${toFaDigits(filtered.length)}`, `شیفت: ${shift === 'all' ? 'همه' : shiftLabel(shift as 'A')}`],
      summary: [
        { label: 'کل سوابق', value: toFaDigits(filtered.length) },
        { label: 'قبول', value: toFaDigits(filtered.filter((item) => item.result === 'passed').length) },
        { label: 'دارای نقص', value: toFaDigits(filtered.filter((item) => item.result === 'failed').length) },
      ],
      tableHead: exportHeaders,
      tableRows: exportRows(),
      footerNote: 'سوابق بازرسی فقط خواندنی است و حذف یا بازنویسی نمی‌شود.',
    });
    logExport(`خروجی PDF سوابق بازرسی (${toFaDigits(filtered.length)} سابقه)`);
  };

  const columns: Column<Inspection>[] = [
    {
      key: 'date',
      header: 'تاریخ و ساعت',
      render: (item) => <span className="small nowrap">{formatDateTime(item.inspectedAt)}</span>,
    },
    {
      key: 'plate',
      header: 'پلاک خودرو',
      render: (item) => {
        const vehicle = vehicleById.get(item.vehicleId);
        return vehicle ? <PlateBadge plate={vehicle.plate} size="sm" /> : <span className="tiny num">{item.plateSnapshot}</span>;
      },
    },
    {
      key: 'driver',
      header: 'راننده',
      render: (item) => (
        <span className="small">{vehicleById.get(item.vehicleId)?.driverName ?? item.driverSnapshot}</span>
      ),
    },
    {
      key: 'shift',
      header: 'شیفت',
      render: (item) => <Badge tone="neutral">{shiftLabel(item.shift)}</Badge>,
    },
    {
      key: 'equipment',
      header: 'تجهیزات (دوربین / ردیاب / کپسول / چراغ)',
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
      render: (item) => <span className="small nowrap">{item.inspectorName}</span>,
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
        title="سوابق بازرسی"
        subtitle="آرشیو کامل بازرسی‌ها — هر ثبت به‌صورت دائمی نگهداری می‌شود"
        actions={
          can('reports.export') ? (
            <>
              <Button size="sm" icon="download" onClick={handleExcel}>
                اکسل
              </Button>
              <Button size="sm" icon="print" onClick={handlePdf}>
                PDF
              </Button>
            </>
          ) : null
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
                placeholder="پلاک، راننده یا بازرس"
                aria-label="جستجو در سوابق"
              />
            </Field>
            <Field label="از تاریخ">
              <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
            <Field label="تا تاریخ">
              <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </Field>
            <Field label="شیفت">
              <Select value={shift} onChange={(event) => setShift(event.target.value)}>
                <option value="all">همه شیفت‌ها</option>
                <option value="A">شیفت A</option>
                <option value="B">شیفت B</option>
                <option value="C">شیفت C</option>
              </Select>
            </Field>
            <Field label="نتیجه">
              <Select value={result} onChange={(event) => setResult(event.target.value)}>
                <option value="all">همه نتایج</option>
                <option value="passed">قبول</option>
                <option value="failed">دارای نقص</option>
              </Select>
            </Field>
            <Field label="نوع بازرسی">
              <Select value={type} onChange={(event) => setType(event.target.value)}>
                <option value="all">همه انواع</option>
                <option value="regular">دوره‌ای</option>
                <option value="early">فوق‌العاده</option>
              </Select>
            </Field>
            <Field label="بازرس">
              <Select value={inspector} onChange={(event) => setInspector(event.target.value)}>
                <option value="all">همه بازرس‌ها</option>
                {inspectors.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="نتیجه فیلتر">
              <div className="input" style={{ display: 'flex', alignItems: 'center', background: 'var(--bg)' }}>
                {toFaDigits(filtered.length)} سابقه یافت شد
              </div>
            </Field>
          </div>
        </div>

        <div className="mt-14">
          <DataTable
            columns={columns}
            rows={visible}
            keyOf={(item) => item.id}
            compact
            empty={
              <EmptyState
                icon="history"
                title="سابقه‌ای با این فیلترها یافت نشد"
                text="بازه تاریخ یا فیلترهای جستجو را تغییر دهید."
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
          unit="سابقه"
        />
      </section>

      <InspectionDetailModal inspection={detail} onClose={() => setDetail(null)} />
    </>
  );
}
