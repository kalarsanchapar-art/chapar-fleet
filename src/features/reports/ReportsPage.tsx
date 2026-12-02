import { useMemo, useState } from 'react';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select } from '../../components/ui/Field';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { addDaysKey, dateKeyOfIso, formatDateKey, formatDateTime } from '../../lib/dates';
import {
  EQUIPMENT_LABELS,
  equipmentDefects,
  shiftLabel,
  vehicleSummary,
} from '../../lib/schedule';
import { toFaDigits } from '../../lib/digits';
import { exportToExcel, printReport } from '../../lib/export';

type ReportType = 'inspections' | 'vehicles' | 'defects' | 'inspectors';

const REPORT_OPTIONS: { id: ReportType; label: string; description: string }[] = [
  { id: 'inspections', label: 'سوابق بازرسی', description: 'تمام بازرسی‌های ثبت‌شده در بازه انتخابی' },
  { id: 'vehicles', label: 'وضعیت ناوگان', description: 'فهرست خودروها با آخرین بازرسی و موعد بعدی' },
  { id: 'defects', label: 'تجهیزات معیوب', description: 'خودروهایی که در آخرین بازرسی نقص داشته‌اند' },
  { id: 'inspectors', label: 'عملکرد بازرسان', description: 'تعداد و نتیجه بازرسی‌های هر بازرس' },
];

interface TableRow {
  id: string;
  cells: string[];
}

const PREVIEW_LIMIT = 50;

export function ReportsPage() {
  const { inspections, vehicles, today, can, logExport, notify, users } = useApp();

  const [type, setType] = useState<ReportType>('inspections');
  const [from, setFrom] = useState(addDaysKey(today, -30));
  const [to, setTo] = useState(today);
  const [shift, setShift] = useState('all');
  const [result, setResult] = useState('all');
  const [inspector, setInspector] = useState('all');

  const vehicleById = useMemo(() => {
    const map = new Map<string, (typeof vehicles)[number]>();
    vehicles.forEach((vehicle) => map.set(vehicle.id, vehicle));
    return map;
  }, [vehicles]);

  const inspectors = useMemo(() => {
    const names = new Set<string>();
    inspections.forEach((item) => names.add(item.inspectorName));
    users.forEach((user) => {
      if (user.roleId === 'inspector' || user.roleId === 'manager') names.add(user.fullName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [inspections, users]);

  const rangeInspections = useMemo(
    () =>
      inspections.filter((item) => {
        const day = dateKeyOfIso(item.inspectedAt);
        if (from && day < from) return false;
        if (to && day > to) return false;
        return true;
      }),
    [inspections, from, to],
  );

  const filteredInspections = useMemo(
    () =>
      rangeInspections.filter((item) => {
        if (shift !== 'all' && item.shift !== shift) return false;
        if (result !== 'all' && item.result !== result) return false;
        if (inspector !== 'all' && item.inspectorName !== inspector) return false;
        return true;
      }),
    [rangeInspections, shift, result, inspector],
  );

  const report = useMemo<{ headers: string[]; rows: TableRow[]; title: string; subtitle: string }>(() => {
    if (type === 'vehicles') {
      return {
        title: 'گزارش وضعیت ناوگان',
        subtitle: `${toFaDigits(vehicles.length)} خودرو`,
        headers: ['پلاک', 'راننده', 'مالک', 'دوربین', 'ردیاب', 'آخرین بازرسی', 'موعد بعدی', 'وضعیت', 'نقص تجهیزات'],
        rows: vehicles.map((vehicle) => {
          const summary = vehicleSummary(vehicle.id, inspections, today);
          return {
            id: vehicle.id,
            cells: [
              `${vehicle.plate.left} ${vehicle.plate.letter} ${vehicle.plate.right} - ${vehicle.plate.region}`,
              vehicle.driverName,
              vehicle.ownerName,
              vehicle.cameraAsset,
              vehicle.gpsAsset,
              summary.lastInspectionDateKey ? formatDateKey(summary.lastInspectionDateKey, 'short') : '—',
              summary.nextDueDate ? formatDateKey(summary.nextDueDate, 'short') : '—',
              vehicle.active ? 'فعال' : 'غیرفعال',
              summary.defects.length ? summary.defects.map((key) => EQUIPMENT_LABELS[key]).join('، ') : 'ندارد',
            ],
          };
        }),
      };
    }

    if (type === 'defects') {
      const rows = vehicles
        .map((vehicle) => ({ vehicle, summary: vehicleSummary(vehicle.id, inspections, today) }))
        .filter((row) => row.summary.defects.length > 0);
      return {
        title: 'گزارش تجهیزات معیوب ناوگان',
        subtitle: `${toFaDigits(rows.length)} خودرو با تجهیز ناسالم`,
        headers: ['پلاک', 'راننده', 'تجهیزات معیوب', 'آخرین بازرسی', 'بازرس', 'موعد بازرسی بعدی'],
        rows: rows.map(({ vehicle, summary }) => ({
          id: vehicle.id,
          cells: [
            `${vehicle.plate.left} ${vehicle.plate.letter} ${vehicle.plate.right} - ${vehicle.plate.region}`,
            vehicle.driverName,
            summary.defects.map((key) => EQUIPMENT_LABELS[key]).join('، '),
            summary.lastInspection ? formatDateTime(summary.lastInspection.inspectedAt) : '—',
            summary.lastInspection?.inspectorName ?? '—',
            summary.nextDueDate ? formatDateKey(summary.nextDueDate, 'short') : '—',
          ],
        })),
      };
    }

    if (type === 'inspectors') {
      const grouped = new Map<string, { total: number; passed: number; failed: number }>();
      filteredInspections.forEach((item) => {
        const current = grouped.get(item.inspectorName) ?? { total: 0, passed: 0, failed: 0 };
        current.total += 1;
        if (item.result === 'passed') current.passed += 1;
        else current.failed += 1;
        grouped.set(item.inspectorName, current);
      });
      return {
        title: 'گزارش عملکرد بازرسان',
        subtitle: `بازه ${formatDateKey(from, 'short')} تا ${formatDateKey(to, 'short')}`,
        headers: ['بازرس', 'تعداد بازرسی', 'بازرسی قبول', 'بازرسی دارای نقص', 'درصد قبولی'],
        rows: Array.from(grouped.entries())
          .sort((a, b) => b[1].total - a[1].total)
          .map(([name, stats]) => ({
            id: name,
            cells: [
              name,
              toFaDigits(stats.total),
              toFaDigits(stats.passed),
              toFaDigits(stats.failed),
              `${toFaDigits(Math.round((stats.passed / Math.max(1, stats.total)) * 100))}٪`,
            ],
          })),
      };
    }

    return {
      title: 'گزارش سوابق بازرسی',
      subtitle: `بازه ${formatDateKey(from, 'short')} تا ${formatDateKey(to, 'short')}`,
      headers: ['تاریخ و ساعت', 'پلاک', 'راننده', 'شیفت', 'دوربین', 'ردیاب', 'کپسول', 'چراغ‌ها', 'نتیجه', 'نوع', 'بازرس'],
      rows: filteredInspections.map((item) => {
        const vehicle = vehicleById.get(item.vehicleId);
        return {
          id: item.id,
          cells: [
            formatDateTime(item.inspectedAt),
            item.plateSnapshot,
            vehicle?.driverName ?? item.driverSnapshot,
            shiftLabel(item.shift),
            item.camera === 'ok' ? 'سالم' : item.camera === 'faulty' ? 'معیوب' : item.camera === 'missing' ? 'نصب نشده' : 'نامشخص',
            item.gps === 'ok' ? 'سالم' : item.gps === 'faulty' ? 'معیوب' : item.gps === 'missing' ? 'نصب نشده' : 'نامشخص',
            item.fireExtinguisher === 'ok' ? 'سالم' : item.fireExtinguisher === 'faulty' ? 'معیوب' : item.fireExtinguisher === 'missing' ? 'نصب نشده' : 'نامشخص',
            item.lights === 'ok' ? 'سالم' : item.lights === 'faulty' ? 'معیوب' : item.lights === 'missing' ? 'نصب نشده' : 'نامشخص',
            item.result === 'passed' ? 'قبول' : 'دارای نقص',
            item.type === 'regular' ? 'دوره‌ای' : 'فوق‌العاده',
            item.inspectorName,
          ],
        };
      }),
    };
  }, [type, vehicles, inspections, filteredInspections, today, from, to, vehicleById]);

  const passedCount = filteredInspections.filter((item) => item.result === 'passed').length;
  const failedCount = filteredInspections.filter((item) => item.result === 'failed').length;
  const defectVehicles = vehicles.filter(
    (vehicle) => vehicleSummary(vehicle.id, inspections, today).defects.length > 0,
  ).length;

  const previewRows = report.rows.slice(0, PREVIEW_LIMIT);

  const columns: Column<TableRow>[] = report.headers.map((header, index) => ({
    key: `col-${index}`,
    header,
    render: (row) => <span className={index === 0 ? 'small' : 'small'}>{row.cells[index] ?? '—'}</span>,
  }));

  const handleExcel = () => {
    exportToExcel(`chapar-report-${type}`, report.headers, report.rows.map((row) => row.cells));
    logExport(`خروجی اکسل ${report.title}`);
    notify('فایل اکسل گزارش آماده شد.', 'ok');
  };

  const handlePdf = () => {
    printReport({
      title: report.title,
      subtitle: report.subtitle,
      meta: [
        `بازه تاریخ: ${formatDateKey(from, 'short')} تا ${formatDateKey(to, 'short')}`,
        `شیفت: ${shift === 'all' ? 'همه' : shiftLabel(shift as 'A')}`,
        `بازرس: ${inspector === 'all' ? 'همه' : inspector}`,
      ],
      summary: [
        { label: 'تعداد سطر', value: toFaDigits(report.rows.length) },
        { label: 'بازرسی قبول', value: toFaDigits(passedCount) },
        { label: 'بازرسی دارای نقص', value: toFaDigits(failedCount) },
        { label: 'خودرو با تجهیز معیوب', value: toFaDigits(defectVehicles) },
      ],
      tableHead: report.headers,
      tableRows: report.rows.map((row) => row.cells),
    });
    logExport(`خروجی PDF ${report.title}`);
  };

  return (
    <>
      <PageHeader
        title="گزارش‌ها و خروجی‌ها"
        subtitle="گزارش‌های تحلیلی ناوگان با امکان خروجی اکسل و PDF"
        actions={
          can('reports.export') ? (
            <>
              <Button size="sm" icon="download" onClick={handleExcel}>
                خروجی اکسل
              </Button>
              <Button size="sm" icon="print" onClick={handlePdf}>
                خروجی PDF
              </Button>
            </>
          ) : null
        }
      />

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card__body">
          <div className="grid-4" style={{ marginBottom: 16 }}>
            {REPORT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={['schedule-card', type === option.id ? 'schedule-card--ok' : '']
                  .filter(Boolean)
                  .join(' ')}
                style={{
                  textAlign: 'right',
                  borderColor: type === option.id ? 'var(--navy-600)' : undefined,
                  background: type === option.id ? 'var(--blue-50)' : undefined,
                }}
                onClick={() => setType(option.id)}
              >
                <span className="section-title">{option.label}</span>
                <span className="tiny muted">{option.description}</span>
              </button>
            ))}
          </div>

          <div className="report-filters">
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
            <Field label="نتیجه بازرسی">
              <Select value={result} onChange={(event) => setResult(event.target.value)}>
                <option value="all">همه نتایج</option>
                <option value="passed">قبول</option>
                <option value="failed">دارای نقص</option>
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
          </div>
        </div>
      </section>

      <section className="grid-4" style={{ marginBottom: 16 }}>
        <StatCard
          label="بازرسی‌های بازه"
          value={filteredInspections.length}
          hint={`${formatDateKey(from, 'short')} تا ${formatDateKey(to, 'short')}`}
          icon="clipboard"
          tone="info"
        />
        <StatCard label="بازرسی قبول" value={passedCount} hint="بدون نقص تجهیزات" icon="check" tone="ok" />
        <StatCard
          label="بازرسی دارای نقص"
          value={failedCount}
          hint={equipmentDefectsLabel(filteredInspections)}
          icon="warning"
          tone="danger"
        />
        <StatCard
          label="خودرو با تجهیز معیوب"
          value={defectVehicles}
          hint="بر اساس آخرین بازرسی هر خودرو"
          icon="truck"
          tone="warn"
        />
      </section>

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">{report.title}</div>
            <div className="card__sub">
              {report.subtitle} — {toFaDigits(report.rows.length)} سطر
              {report.rows.length > PREVIEW_LIMIT
                ? ` (نمایش ${toFaDigits(PREVIEW_LIMIT)} سطر نخست؛ خروجی شامل همه سطرها است)`
                : ''}
            </div>
          </div>
        </div>
        <div className="card__body card__body--tight">
          <DataTable
            columns={columns}
            rows={previewRows}
            keyOf={(row) => row.id}
            compact
            empty={
              <EmptyState
                icon="chart"
                title="داده‌ای برای این گزارش وجود ندارد"
                text="بازه تاریخ یا فیلترها را تغییر دهید."
              />
            }
          />
        </div>
      </section>
    </>
  );
}

function equipmentDefectsLabel(list: { camera: string; gps: string; fireExtinguisher: string; lights: string }[]): string {
  const count = list.filter((item) =>
    [item.camera, item.gps, item.fireExtinguisher, item.lights].some((status) => status !== 'ok'),
  ).length;
  return count > 0 ? `${toFaDigits(count)} مورد با نقص تجهیزات` : 'همه تجهیزات سالم';
}
