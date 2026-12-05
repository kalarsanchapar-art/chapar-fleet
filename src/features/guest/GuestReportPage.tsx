import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../state/AppStore';
import { api } from '../../lib/api';
import type { GuestVisit, GuestVisitPage } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field, Input, SearchField, Select } from '../../components/ui/Field';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { toFaDigits } from '../../lib/digits';
import { exportToExcel, printReport } from '../../lib/export';
import {
  formatDuration,
  formatTehranDate,
  formatTehranTime,
  guestEntryUrl,
  guestPeriodRange,
  guestPlateLabel,
  type GuestPeriod,
} from '../../lib/guest';

/* ─────────────────────────────────────────────────────────────
   گزارش ورود و خروج خودروهای مهمان
   دسترسی با مجوز «guest.view» و ثبت خروج با مجوز «guest.exit».
   همه زمان‌ها به وقت تهران و مستقیماً از رکوردهای دیتابیس.
   ───────────────────────────────────────────────────────────── */

const PAGE_SIZE = 20;
const EXPORT_PAGE_SIZE = 200;

type SortKey = 'entry_desc' | 'entry_asc' | 'name' | 'duration';

interface Filters {
  name: string;
  plate: string;
  entryFrom: string;
  entryTo: string;
  exitFrom: string;
  exitTo: string;
  status: '' | 'inside' | 'exited';
  sort: SortKey;
}

const EMPTY_FILTERS: Filters = {
  name: '',
  plate: '',
  entryFrom: '',
  entryTo: '',
  exitFrom: '',
  exitTo: '',
  status: '',
  sort: 'entry_desc',
};

function statusLabel(visit: GuestVisit): string {
  return visit.status === 'inside' ? 'داخل مجموعه' : 'خارج‌شده';
}

function durationLabel(visit: GuestVisit): string {
  return visit.durationMinutes === null ? 'در حال حضور' : formatDuration(visit.durationMinutes);
}

export function GuestReportPage() {
  const { serverMode, can, notify, logExport } = useApp();
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<GuestVisitPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exitingId, setExitingId] = useState('');

  useEffect(() => {
    if (!serverMode) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    api
      .guestVisits({ ...filters, page, pageSize: PAGE_SIZE })
      .then((response) => {
        if (active) setData(response);
      })
      .catch((error: unknown) => {
        if (active) {
          notify(error instanceof Error ? error.message : 'دریافت گزارش مهمانان انجام نشد.', 'danger');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, page, revision, serverMode, notify]);

  const visits = data?.visits ?? [];
  const stats = data?.stats ?? { insideCount: 0, entriesInRange: 0, exitsInRange: 0 };
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const updateFilter = useCallback(<K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }, []);

  const applyPeriod = (period: GuestPeriod) => {
    const range = guestPeriodRange(period);
    setFilters((current) => ({ ...current, entryFrom: range.entryFrom, entryTo: range.entryTo }));
    setPage(1);
  };

  /** همه رکوردهای منطبق با فیلترها، برای خروجی کامل اکسل و PDF. */
  const loadAllVisits = useCallback(async (): Promise<GuestVisit[]> => {
    const first = await api.guestVisits({ ...filters, page: 1, pageSize: EXPORT_PAGE_SIZE });
    const collected = [...first.visits];
    const pages = Math.ceil(first.total / (first.pageSize || EXPORT_PAGE_SIZE));
    for (let index = 2; index <= pages; index += 1) {
      const next = await api.guestVisits({ ...filters, page: index, pageSize: EXPORT_PAGE_SIZE });
      collected.push(...next.visits);
    }
    return collected;
  }, [filters]);

  const exportHeaders = [
    'نام و نام خانوادگی',
    'شماره پلاک',
    'تاریخ ورود',
    'ساعت ورود',
    'تاریخ خروج',
    'ساعت خروج',
    'مدت حضور',
    'وضعیت خودرو',
  ];

  const exportRow = (visit: GuestVisit) => [
    visit.fullName,
    guestPlateLabel(visit),
    formatTehranDate(visit.entryAt, 'short'),
    formatTehranTime(visit.entryAt),
    visit.exitAt ? formatTehranDate(visit.exitAt, 'short') : '—',
    visit.exitAt ? formatTehranTime(visit.exitAt) : '—',
    durationLabel(visit),
    statusLabel(visit),
  ];

  const handleExcel = async () => {
    setExporting(true);
    try {
      const all = await loadAllVisits();
      exportToExcel('chapar-guest-visits', exportHeaders, all.map(exportRow));
      logExport(`خروجی اکسل گزارش ورود و خروج مهمانان (${toFaDigits(all.length)} رکورد)`);
      notify('فایل اکسل گزارش مهمانان آماده شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'خروجی اکسل انجام نشد.', 'danger');
    } finally {
      setExporting(false);
    }
  };

  const handlePdf = async () => {
    setExporting(true);
    try {
      const all = await loadAllVisits();
      printReport({
        title: 'گزارش ورود و خروج خودروهای مهمان',
        subtitle: `${toFaDigits(all.length)} رکورد`,
        meta: [
          filters.entryFrom || filters.entryTo
            ? `بازه ورود: ${filters.entryFrom ? formatTehranDate(`${filters.entryFrom}T00:00:00Z`, 'short') : '—'} تا ${
                filters.entryTo ? formatTehranDate(`${filters.entryTo}T00:00:00Z`, 'short') : '—'
              }`
            : 'بازه ورود: همه سوابق',
        ],
        summary: [
          { label: 'حاضر در مجموعه', value: toFaDigits(stats.insideCount) },
          { label: 'ورودهای بازه', value: toFaDigits(stats.entriesInRange) },
          { label: 'خروج‌های بازه', value: toFaDigits(stats.exitsInRange) },
        ],
        tableHead: exportHeaders,
        tableRows: all.map(exportRow),
        footerNote: 'زمان‌ها به وقت تهران و مستقیماً از سامانه ثبت شده‌اند.',
      });
      logExport(`خروجی PDF گزارش ورود و خروج مهمانان (${toFaDigits(all.length)} رکورد)`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'خروجی PDF انجام نشد.', 'danger');
    } finally {
      setExporting(false);
    }
  };

  const registerExit = async (visit: GuestVisit) => {
    setExitingId(visit.id);
    try {
      await api.guestExit(visit.id);
      notify(`خروج خودروی ${visit.fullName} ثبت شد.`, 'ok');
      setRevision((value) => value + 1);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ثبت خروج انجام نشد.', 'danger');
    } finally {
      setExitingId('');
    }
  };

  const columns: Column<GuestVisit>[] = [
      {
        key: 'name',
        header: 'نام و نام خانوادگی',
        render: (visit) => <div className="table__cell-strong">{visit.fullName}</div>,
      },
      {
        key: 'plate',
        header: 'شماره پلاک',
        render: (visit) => <span className="num small">{guestPlateLabel(visit)}</span>,
      },
      {
        key: 'entryDate',
        header: 'تاریخ ورود',
        render: (visit) => <span className="small nowrap">{formatTehranDate(visit.entryAt, 'short')}</span>,
      },
      {
        key: 'entryTime',
        header: 'ساعت ورود',
        render: (visit) => <span className="small nowrap">{formatTehranTime(visit.entryAt)}</span>,
      },
      {
        key: 'exitDate',
        header: 'تاریخ خروج',
        render: (visit) =>
          visit.exitAt ? (
            <span className="small nowrap">{formatTehranDate(visit.exitAt, 'short')}</span>
          ) : (
            <span className="small muted">—</span>
          ),
      },
      {
        key: 'exitTime',
        header: 'ساعت خروج',
        render: (visit) =>
          visit.exitAt ? (
            <span className="small nowrap">{formatTehranTime(visit.exitAt)}</span>
          ) : (
            <span className="small muted">—</span>
          ),
      },
      {
        key: 'duration',
        header: 'مدت حضور',
        render: (visit) => (
          <span className={['small nowrap', visit.durationMinutes === null ? 'muted' : ''].filter(Boolean).join(' ')}>
            {durationLabel(visit)}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'وضعیت خودرو',
        render: (visit) => (
          <Badge tone={visit.status === 'inside' ? 'ok' : 'neutral'} dot>
            {statusLabel(visit)}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'end',
        render: (visit) =>
          visit.status === 'inside' && can('guest.exit') ? (
            <Button
              size="sm"
              variant="outline"
              icon="logout"
              disabled={exitingId === visit.id}
              onClick={() => void registerExit(visit)}
            >
              ثبت خروج
            </Button>
          ) : null,
      },
  ];

  if (!serverMode) {
    return (
      <>
        <PageHeader
          title="گزارش ورود و خروج خودروهای مهمان"
          subtitle="سوابق ورود مهمانان، مدت حضور و خروج خودروها"
        />
        <div className="notice notice--warn">
          <Icon name="info" size={16} />
          <div>سوابق مهمانان روی دیتابیس سرور نگهداری می‌شود؛ برای مشاهده گزارش، اتصال سرور لازم است.</div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="گزارش ورود و خروج خودروهای مهمان"
        subtitle="جستجو، فیلتر و خروجی کامل ورود و خروج خودروهای مهمان"
        actions={
          <>
            <Button size="sm" icon="login" onClick={() => window.open(guestEntryUrl(), '_blank', 'noopener')}>
              فرم ثبت مهمان
            </Button>
            <Button size="sm" icon="download" onClick={() => void handleExcel()} disabled={exporting}>
              {exporting ? 'در حال آماده‌سازی…' : 'اکسل'}
            </Button>
            <Button size="sm" icon="print" onClick={() => void handlePdf()} disabled={exporting}>
              PDF
            </Button>
          </>
        }
      />

      <section className="grid-3 guest-stats">
        <StatCard
          label="خودروهای حاضر در مجموعه"
          value={stats.insideCount}
          hint="خودروهای مهمانی که خروج آن‌ها ثبت نشده است"
          icon="truck"
          tone={stats.insideCount ? 'warn' : 'ok'}
        />
        <StatCard
          label="ورودهای بازه انتخاب‌شده"
          value={stats.entriesInRange}
          hint="ورودهای منطبق با فیلترهای فعلی"
          icon="login"
          tone="info"
        />
        <StatCard
          label="خروج‌های ثبت‌شده"
          value={stats.exitsInRange}
          hint="خودروهایی که از مجموعه خارج شده‌اند"
          icon="logout"
          tone="ok"
        />
      </section>

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">فیلترها و بازه گزارش</div>
            <div className="card__sub">گزارش روزانه، هفتگی و ماهانه با یک کلیک انتخاب می‌شود.</div>
          </div>
          <div className="btn-group">
            <Button size="sm" variant="outline" onClick={() => applyPeriod('day')}>
              امروز
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPeriod('week')}>
              ۷ روز اخیر
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPeriod('month')}>
              ۳۰ روز اخیر
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              onClick={() => {
                setFilters(EMPTY_FILTERS);
                setPage(1);
              }}
            >
              پاک‌کردن فیلترها
            </Button>
          </div>
        </div>
        <div className="card__body">
          <div className="form-grid guest-filters">
            <Field label="نام و نام خانوادگی">
              <SearchField
                value={filters.name}
                onChange={(event) => updateFilter('name', event.target.value)}
                placeholder="جستجوی نام مهمان"
                aria-label="جستجوی نام مهمان"
              />
            </Field>
            <Field label="شماره پلاک">
              <Input
                value={filters.plate}
                onChange={(event) => updateFilter('plate', event.target.value)}
                placeholder="مثال: ۱۲ ب ۳۴۵"
                maxLength={32}
              />
            </Field>
            <Field label="وضعیت خودرو">
              <Select
                value={filters.status}
                onChange={(event) => updateFilter('status', event.target.value as Filters['status'])}
              >
                <option value="">همه وضعیت‌ها</option>
                <option value="inside">داخل مجموعه</option>
                <option value="exited">خارج‌شده</option>
              </Select>
            </Field>
            <Field label="مرتب‌سازی">
              <Select value={filters.sort} onChange={(event) => updateFilter('sort', event.target.value as SortKey)}>
                <option value="entry_desc">جدیدترین ورود</option>
                <option value="entry_asc">قدیمی‌ترین ورود</option>
                <option value="name">نام مهمان</option>
                <option value="duration">بیشترین مدت حضور</option>
              </Select>
            </Field>
            <Field label="از تاریخ ورود">
              <Input
                type="date"
                value={filters.entryFrom}
                onChange={(event) => updateFilter('entryFrom', event.target.value)}
              />
            </Field>
            <Field label="تا تاریخ ورود">
              <Input
                type="date"
                value={filters.entryTo}
                onChange={(event) => updateFilter('entryTo', event.target.value)}
              />
            </Field>
            <Field label="از تاریخ خروج">
              <Input
                type="date"
                value={filters.exitFrom}
                onChange={(event) => updateFilter('exitFrom', event.target.value)}
              />
            </Field>
            <Field label="تا تاریخ خروج">
              <Input
                type="date"
                value={filters.exitTo}
                onChange={(event) => updateFilter('exitTo', event.target.value)}
              />
            </Field>
          </div>

          <div className="guest-report__count">
            {loading ? 'در حال دریافت گزارش…' : `${toFaDigits(total)} رکورد با فیلترهای فعلی`}
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={visits}
          keyOf={(visit) => visit.id}
          compact
          empty={
            <EmptyState
              icon="users"
              title="رکوردی با این فیلترها یافت نشد"
              text="بازه تاریخ یا فیلترها را تغییر دهید، یا ثبت ورود مهمان را بررسی کنید."
            />
          }
        />

        <Pagination
          page={data?.page ?? 1}
          pageCount={pageCount}
          total={total}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          unit="رکورد"
        />
      </section>

      <div className="guest-report__hint">
        <Icon name="info" size={15} />
        <span>
          آدرس فرم عمومی ثبت مهمان: <code dir="ltr">{guestEntryUrl()}</code> — این آدرس را می‌توانید روی دستگاه گیت
          باز کنید؛ مهمان به هیچ بخش داخلی دسترسی ندارد.
        </span>
      </div>
    </>
  );
}
