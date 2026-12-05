import { useEffect, useState } from 'react';
import { useApp } from '../../state/AppStore';
import { api } from '../../lib/api';
import type {
  GuestRegistrationListPage,
  GuestRegistrationRequest,
  GuestRegistrationStatus,
  GuestRegistrationSummary,
} from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, SearchField, Select } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { formatTehranDate, formatTehranTime } from '../../lib/guest';
import { toFaDigits } from '../../lib/digits';

const PAGE_SIZE = 20;
const STATUS_LABELS: Record<GuestRegistrationStatus, string> = {
  pending: 'در انتظار بررسی',
  approved: 'تأیید شده',
  rejected: 'رد شده',
};

type Filters = {
  search: string;
  status: '' | GuestRegistrationStatus;
  dateFrom: string;
  dateTo: string;
};

const EMPTY_FILTERS: Filters = { search: '', status: '', dateFrom: '', dateTo: '' };

function statusTone(status: GuestRegistrationStatus): 'warn' | 'ok' | 'neutral' {
  if (status === 'approved') return 'ok';
  if (status === 'pending') return 'warn';
  return 'neutral';
}

function visitDateLabel(date: string): string {
  return date ? formatTehranDate(`${date}T00:00:00.000Z`, 'short') : '—';
}

function submittedAtLabel(value: string): string {
  if (!value) return '—';
  return `${formatTehranDate(value, 'short')}، ${formatTehranTime(value)}`;
}

export function GuestRegistrationsPage() {
  const { serverMode, notify } = useApp();
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<GuestRegistrationListPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [changingId, setChangingId] = useState('');
  const [selected, setSelected] = useState<GuestRegistrationRequest | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    if (!serverMode) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    api.guestRegistrationRequests({ ...filters, page, pageSize: PAGE_SIZE })
      .then((response) => {
        if (active) setData(response);
      })
      .catch((error: unknown) => {
        if (active) notify(error instanceof Error ? error.message : 'دریافت درخواست‌های مهمان انجام نشد.', 'danger');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, page, revision, serverMode, notify]);

  const updateFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const openDetails = async (request: GuestRegistrationSummary) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setSelected(null);
    try {
      const result = await api.guestRegistration(request.id);
      setSelected(result.request);
    } catch (error) {
      setDetailOpen(false);
      notify(error instanceof Error ? error.message : 'دریافت جزئیات مهمان انجام نشد.', 'danger');
    } finally {
      setDetailLoading(false);
    }
  };

  const changeStatus = async (request: GuestRegistrationSummary, status: GuestRegistrationStatus) => {
    if (request.status === status) return;
    setChangingId(request.id);
    try {
      const result = await api.updateGuestRegistrationStatus(request.id, status);
      notify(`وضعیت درخواست ${request.firstName} ${request.lastName} تغییر کرد.`, 'ok');
      if (selected?.id === request.id) setSelected(result.request);
      setRevision((value) => value + 1);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'تغییر وضعیت درخواست انجام نشد.', 'danger');
      setRevision((value) => value + 1);
    } finally {
      setChangingId('');
    }
  };

  const columns: Column<GuestRegistrationSummary>[] = [
    {
      key: 'guest',
      header: 'نام مهمان',
      render: (request) => <div className="table__cell-strong">{request.firstName} {request.lastName}</div>,
    },
    {
      key: 'organization',
      header: 'شرکت یا سازمان',
      render: (request) => <span>{request.organization}</span>,
    },
    {
      key: 'visit',
      header: 'زمان مراجعه',
      render: (request) => <span className="small nowrap">{visitDateLabel(request.visitDate)}، {toFaDigits(request.visitTime)}</span>,
    },
    {
      key: 'submitted',
      header: 'زمان ثبت درخواست',
      render: (request) => <span className="small nowrap">{submittedAtLabel(request.submittedAt)}</span>,
    },
    {
      key: 'status',
      header: 'وضعیت',
      render: (request) => <Badge tone={statusTone(request.status)} dot>{STATUS_LABELS[request.status]}</Badge>,
    },
    {
      key: 'actions',
      header: 'مدیریت',
      align: 'end',
      render: (request) => (
        <div className="guest-registration-admin__actions">
          <Button size="sm" variant="outline" onClick={() => void openDetails(request)}>جزئیات</Button>
          <Select
            aria-label={`تغییر وضعیت ${request.firstName} ${request.lastName}`}
            className="guest-registration-admin__status"
            value={request.status}
            disabled={changingId === request.id}
            onChange={(event) => void changeStatus(request, event.target.value as GuestRegistrationStatus)}
          >
            <option value="pending">در انتظار بررسی</option>
            <option value="approved">تأیید شده</option>
            <option value="rejected">رد شده</option>
          </Select>
        </div>
      ),
    },
  ];

  if (!serverMode) {
    return (
      <>
        <PageHeader title="مدیریت مهمانان" subtitle="بررسی و تعیین وضعیت درخواست‌های مراجعه" />
        <div className="notice notice--warn"><Icon name="info" size={16} /><span>برای مدیریت درخواست‌ها اتصال به دیتابیس سرور لازم است.</span></div>
      </>
    );
  }

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader title="مدیریت مهمانان" subtitle="مشاهده جزئیات، جستجو و بررسی درخواست‌های ثبت‌نام مهمانان" />
      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">درخواست‌های ثبت‌نام</div>
            <div className="card__sub">اطلاعات هویتی فقط در این بخش و برای کاربران دارای مجوز نمایش داده می‌شود.</div>
          </div>
        </div>
        <div className="card__body">
          <div className="form-grid guest-registration-admin__filters">
            <Field label="جستجو بر اساس نام، کد ملی یا موبایل">
              <SearchField value={filters.search} onChange={(event) => updateFilter('search', event.target.value)} placeholder="نام، کد ملی یا شماره همراه" />
            </Field>
            <Field label="وضعیت">
              <Select value={filters.status} onChange={(event) => updateFilter('status', event.target.value as Filters['status'])}>
                <option value="">همه وضعیت‌ها</option>
                <option value="pending">در انتظار بررسی</option>
                <option value="approved">تأیید شده</option>
                <option value="rejected">رد شده</option>
              </Select>
            </Field>
            <Field label="از تاریخ مراجعه"><Input type="date" value={filters.dateFrom} onChange={(event) => updateFilter('dateFrom', event.target.value)} /></Field>
            <Field label="تا تاریخ مراجعه"><Input type="date" value={filters.dateTo} onChange={(event) => updateFilter('dateTo', event.target.value)} /></Field>
          </div>
          <div className="guest-registration-admin__count">
            {loading ? 'در حال دریافت درخواست‌ها…' : `${toFaDigits(total)} درخواست`}
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); setRevision((value) => value + 1); }}>پاک‌کردن فیلترها</Button>
          </div>
        </div>
        <DataTable
          columns={columns}
          rows={data?.requests ?? []}
          keyOf={(request) => request.id}
          compact
          empty={<EmptyState icon="users" title="درخواستی یافت نشد" text="فیلترها را تغییر دهید یا بعداً دوباره بررسی کنید." />}
        />
        <Pagination page={data?.page ?? 1} pageCount={pageCount} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} unit="درخواست" />
      </section>

      <Modal
        open={detailOpen}
        title="جزئیات درخواست مهمان"
        subtitle={selected ? STATUS_LABELS[selected.status] : 'اطلاعات فقط برای کاربران دارای مجوز نمایش داده می‌شود.'}
        onClose={() => setDetailOpen(false)}
        size="lg"
      >
        {detailLoading ? <div className="empty"><span className="muted small">در حال دریافت جزئیات…</span></div> : null}
        {selected ? (
          <div className="guest-registration-admin__details">
            <div><span>نام و نام خانوادگی</span><strong>{selected.firstName} {selected.lastName}</strong></div>
            <div><span>کد ملی</span><strong dir="ltr">{toFaDigits(selected.nationalId)}</strong></div>
            <div><span>شماره تلفن همراه</span><strong dir="ltr">{toFaDigits(selected.mobile)}</strong></div>
            <div><span>شرکت یا سازمان</span><strong>{selected.organization}</strong></div>
            <div><span>شخص یا واحد مورد ملاقات</span><strong>{selected.hostUnit}</strong></div>
            <div><span>زمان مراجعه</span><strong>{visitDateLabel(selected.visitDate)}، {toFaDigits(selected.visitTime)}</strong></div>
            <div className="guest-registration-admin__detail-wide"><span>علت مراجعه</span><strong>{selected.visitReason}</strong></div>
            <div className="guest-registration-admin__detail-wide"><span>توضیحات تکمیلی</span><strong>{selected.notes || '—'}</strong></div>
            <div><span>زمان ثبت درخواست</span><strong>{submittedAtLabel(selected.submittedAt)}</strong></div>
            <div><span>آخرین بررسی</span><strong>{selected.reviewedAt ? submittedAtLabel(selected.reviewedAt) : 'هنوز بررسی نشده'}</strong></div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
