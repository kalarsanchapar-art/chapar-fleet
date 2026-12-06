import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../../state/AppStore';
import { api } from '../../lib/api';
import type { SecurityBootstrap, SecurityEventPage, SecuritySeverity, SecurityVehicle } from '../../types';
import { formatDateTime } from '../../lib/dates';
import { formatPlate } from '../../lib/plates';
import { toFaDigits } from '../../lib/digits';
import { exportToExcel } from '../../lib/export';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field, Input, SearchField, Select, Textarea } from '../../components/ui/Field';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { ProtectedVehiclePhoto } from '../../components/ui/ProtectedVehiclePhoto';
import { Tabs } from '../../components/ui/Tabs';
import { Icon } from '../../components/ui/Icon';
import { SecurityAttachmentGallery } from './SecurityAttachmentGallery';
import { SecurityScanTab } from './SecurityScanTab';
import { VehicleVisitsTab } from './VehicleVisitsTab';

const EMPTY: SecurityBootstrap = {
  lines: [],
  shifts: [],
  events: [],
  violations: [],
  notifications: [],
  history: [],
};

const SEVERITY_LABELS: Record<SecuritySeverity, string> = {
  low: 'کم',
  medium: 'متوسط',
  high: 'زیاد',
  critical: 'بحرانی',
};

const SEVERITY_TONES: Record<SecuritySeverity, 'ok' | 'warn' | 'danger' | 'neutral'> = {
  low: 'ok',
  medium: 'warn',
  high: 'danger',
  critical: 'danger',
};

const XRAY_LABELS = {
  pending: 'بررسی نشده',
  clear: 'سالم',
  flagged: 'نیازمند بررسی',
  not_required: 'بدون نیاز',
} as const;

function localDateTime(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function normalizePlate(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();
}

/** پیام کوتاه و خوانا از خطاهای API. */
function causeMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * صفحه حراست (نسخه ۲٫۰)
 * اسکن بارکد خودرو، ثبت خودکار ورود و خروج و سوابق قطعی؛
 * امکانات قبلی (تردد کامیون، تخلفات و تنظیمات) در تب‌ها حفظ شده‌اند.
 */
export function SecurityPage() {
  const { serverMode, can, notify, logExport } = useApp();
  const [tab, setTab] = useState('scan');
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<SecurityBootstrap>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [vehicles, setVehicles] = useState<SecurityVehicle[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<SecurityVehicle | null>(null);
  const [gateFiles, setGateFiles] = useState<File[]>([]);
  const [violationFiles, setViolationFiles] = useState<File[]>([]);
  const [eventPage, setEventPage] = useState<SecurityEventPage>({ events: [], total: 0, page: 1, pageSize: 30 });
  const [eventPageNumber, setEventPageNumber] = useState(1);
  const [eventPageLoading, setEventPageLoading] = useState(false);
  const [exportingEvents, setExportingEvents] = useState(false);
  const [eventPageRevision, setEventPageRevision] = useState(0);
  const [eventFilters, setEventFilters] = useState({ plate: '', direction: '', lineId: '', shiftId: '', xrayStatus: '', from: '', to: '', route: '' });
  const [gate, setGate] = useState({
    plate: '',
    direction: 'entry' as 'entry' | 'exit',
    lineId: '',
    shiftId: '',
    driverName: '',
    carrier: '',
    cargo: '',
    source: '',
    destination: '',
    route: '',
    xrayStatus: 'pending' as 'pending' | 'clear' | 'flagged' | 'not_required',
    occurredAt: localDateTime(),
    notes: '',
  });
  const [violation, setViolation] = useState({
    plate: '',
    type: 'تردد غیرمجاز',
    severity: 'medium' as SecuritySeverity,
    details: '',
  });
  const [line, setLine] = useState({ name: '', division: '' });
  const [shift, setShift] = useState({ name: '', startTime: '06:00', endTime: '14:00' });

  const refresh = useCallback(async () => {
    if (!serverMode) {
      setLoading(false);
      return;
    }
    try {
      const response = await api.securityBootstrap();
      setData(response.data);
    } catch (error) {
      notify(causeMessage(error, 'دریافت اطلاعات حراست انجام نشد.'), 'danger');
    } finally {
      setLoading(false);
    }
  }, [serverMode, notify]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** پس از هر ثبت تردد، گزارش‌ها و شمارنده‌ها تازه می‌شوند. */
  const bumpRevision = useCallback(() => {
    setRevision((value) => value + 1);
    setEventPageRevision((value) => value + 1);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!serverMode) return undefined;
    let active = true;
    setEventPageLoading(true);
    api.securityEvents({ ...eventFilters, page: eventPageNumber, pageSize: 30 })
      .then((response) => { if (active) setEventPage(response); })
      .catch((error: unknown) => { if (active) notify(causeMessage(error, 'گزارش تردد دریافت نشد.'), 'danger'); })
      .finally(() => { if (active) setEventPageLoading(false); });
    return () => { active = false; };
  }, [serverMode, eventFilters, eventPageNumber, eventPageRevision, notify]);

  useEffect(() => {
    if (!serverMode || query.trim().length < 2) {
      setVehicles([]);
      setSearching(false);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      api.searchSecurityVehicles(query.trim())
        .then((response) => setVehicles(response.vehicles))
        .catch((error: unknown) => notify(causeMessage(error, 'جستجوی خودرو انجام نشد.'), 'danger'))
        .finally(() => setSearching(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, serverMode, notify]);

  const unread = data.notifications.filter((item) => !item.readAt).length;
  const openViolations = data.violations.filter((item) => item.status === 'open');
  const todayEvents = data.events.filter((item) => item.occurredAt.slice(0, 10) === new Date().toISOString().slice(0, 10));

  const filteredCase = useMemo(() => {
    if (!selectedVehicle) return { events: [], violations: [] };
    const key = normalizePlate(formatPlate(selectedVehicle.plate));
    return {
      events: data.events.filter((item) => item.vehicleId === selectedVehicle.id || normalizePlate(item.plate) === key),
      violations: data.violations.filter((item) => item.vehicleId === selectedVehicle.id || normalizePlate(item.plate) === key),
    };
  }, [data.events, data.violations, selectedVehicle]);

  const submitGate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!gate.plate.trim()) {
      notify('پلاک کامیون را وارد کنید.', 'warn');
      return;
    }
    if (gateFiles.length > 10) {
      notify('برای هر رویداد حداکثر ۱۰ تصویر پیوست کنید.', 'warn');
      return;
    }
    try {
      const response = await api.securityPost('/security/events', {
        ...gate,
        occurredAt: new Date(gate.occurredAt).toISOString(),
      });
      setData(response.data);
      setGate((current) => ({ ...current, plate: '', driverName: '', carrier: '', cargo: '', source: '', destination: '', route: '', xrayStatus: 'pending', notes: '', occurredAt: localDateTime() }));
      const files = gateFiles;
      setGateFiles([]);
      if (response.eventId && files.length) {
        const uploads = await Promise.allSettled(files.map((file) => api.uploadSecurityAttachment('events', response.eventId!, file)));
        await refresh();
        if (uploads.some((item) => item.status === 'rejected')) {
          setEventPageRevision((value) => value + 1);
          notify('تردد ثبت شد، اما بارگذاری یک یا چند تصویر انجام نشد.', 'warn');
          return;
        }
      }
      setEventPageRevision((value) => value + 1);
      notify('تردد کامیون ثبت شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'ثبت تردد انجام نشد.'), 'danger');
    }
  };

  const submitViolation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (violationFiles.length > 10) {
      notify('برای هر تخلف حداکثر ۱۰ تصویر پیوست کنید.', 'warn');
      return;
    }
    try {
      const response = await api.securityPost('/security/violations', violation);
      setData(response.data);
      setViolation({ plate: '', type: 'تردد غیرمجاز', severity: 'medium', details: '' });
      const files = violationFiles;
      setViolationFiles([]);
      if (response.violationId && files.length) {
        const uploads = await Promise.allSettled(files.map((file) => api.uploadSecurityAttachment('violations', response.violationId!, file)));
        await refresh();
        if (uploads.some((item) => item.status === 'rejected')) {
          notify('تخلف ثبت شد، اما بارگذاری یک یا چند تصویر انجام نشد.', 'warn');
          return;
        }
      }
      notify('تخلف ثبت و اعلان داخلی ارسال شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'ثبت تخلف انجام نشد.'), 'danger');
    }
  };

  const setViolationStatus = async (id: string, status: 'open' | 'closed') => {
    try {
      const response = await api.securityPatch(`/security/violations/${encodeURIComponent(id)}/status`, { status });
      setData(response.data);
      notify(status === 'closed' ? 'تخلف بسته شد.' : 'تخلف دوباره باز شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'تغییر وضعیت تخلف انجام نشد.'), 'danger');
    }
  };

  const submitLine = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const response = await api.securityPost('/security/lines', line);
      setData(response.data);
      setLine({ name: '', division: '' });
      notify('خط حراست اضافه شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'ثبت خط انجام نشد.'), 'danger');
    }
  };

  const submitShift = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const response = await api.securityPost('/security/shifts', shift);
      setData(response.data);
      setShift({ name: '', startTime: '06:00', endTime: '14:00' });
      notify('شیفت حراست اضافه شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'ثبت شیفت انجام نشد.'), 'danger');
    }
  };

  const toggleLine = async (id: string, active: boolean) => {
    try {
      const response = await api.securityPatch(`/security/lines/${encodeURIComponent(id)}/active`, { active });
      setData(response.data);
      notify('وضعیت خط به‌روزرسانی شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'تغییر وضعیت خط انجام نشد.'), 'danger');
    }
  };

  const toggleShift = async (id: string, active: boolean) => {
    try {
      const response = await api.securityPatch(`/security/shifts/${encodeURIComponent(id)}/active`, { active });
      setData(response.data);
      notify('وضعیت شیفت به‌روزرسانی شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'تغییر وضعیت شیفت انجام نشد.'), 'danger');
    }
  };

  const markRead = async (id: string) => {
    try {
      const response = await api.markSecurityNotificationRead(id);
      setData(response.data);
    } catch (error) {
      notify(causeMessage(error, 'به‌روزرسانی اعلان انجام نشد.'), 'danger');
    }
  };

  const exportEvents = async () => {
    setExportingEvents(true);
    try {
      const pageSize = 200;
      const firstPage = await api.securityEvents({ ...eventFilters, page: 1, pageSize });
      const events = [...firstPage.events];
      const pageCount = Math.ceil(firstPage.total / firstPage.pageSize);
      for (let page = 2; page <= pageCount; page += 1) {
        const response = await api.securityEvents({ ...eventFilters, page, pageSize });
        events.push(...response.events);
      }

      exportToExcel(
        'chapar-security-gate-events',
        ['پلاک', 'نوع تردد', 'خط', 'شیفت', 'تقسیم‌بندی', 'مبدأ', 'مقصد', 'مسیر', 'ایکس‌ری', 'راننده', 'شرکت حمل', 'بار', 'زمان', 'ثبت‌کننده', 'توضیحات'],
        events.map((item) => [
          item.plate,
          item.direction === 'entry' ? 'ورود' : 'خروج',
          data.lines.find((entry) => entry.id === item.lineId)?.name || '—',
          data.shifts.find((entry) => entry.id === item.shiftId)?.name || '—',
          item.division,
          item.source,
          item.destination,
          item.route,
          XRAY_LABELS[item.xrayStatus],
          item.driverName,
          item.carrier,
          item.cargo,
          formatDateTime(item.occurredAt),
          item.createdByName,
          item.notes,
        ]),
      );
      logExport(`خروجی کامل گزارش تردد حراست (${toFaDigits(events.length)} از ${toFaDigits(firstPage.total)} رکورد)`);
      notify('گزارش کامل تردد آماده شد.', 'ok');
    } catch (error) {
      notify(causeMessage(error, 'خروجی گزارش تردد انجام نشد.'), 'danger');
    } finally {
      setExportingEvents(false);
    }
  };

  const updateEventFilter = (key: keyof typeof eventFilters, value: string) => {
    setEventFilters((current) => ({ ...current, [key]: value }));
    setEventPageNumber(1);
  };

  if (!serverMode) {
    return (
      <>
        <PageHeader title="حراست و کنترل تردد" subtitle="ثبت ورود و خروج خودروها و پیگیری رویدادهای حفاظتی" />
        <div className="notice notice--warn">
          <Icon name="info" size={16} />
          <div>ماژول حراست برای حفظ سوابق مشترک، دریافت اعلان‌ها و ثبت امن اطلاعات به اتصال پایگاه‌داده سرور نیاز دارد.</div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="حراست و کنترل تردد"
        subtitle="اسکن بارکد خودرو، ثبت خودکار ورود و خروج و سوابق قطعی تردد"
        actions={<Button size="sm" icon="download" onClick={() => void exportEvents()} disabled={exportingEvents}>{exportingEvents ? 'در حال آماده‌سازی…' : 'گزارش تردد کامیون'}</Button>}
      />

      {loading ? <div className="notice"><Icon name="refresh" size={16} />در حال دریافت اطلاعات حراست…</div> : null}

      <section className="grid-4 security-stats">
        <StatCard label="ورود و خروج امروز" value={todayEvents.length} hint="رویدادهای ثبت‌شده امروز" icon="truck" tone="info" />
        <StatCard label="ورود امروز" value={todayEvents.filter((item) => item.direction === 'entry').length} hint="ورود به محوطه" icon="login" tone="ok" />
        <StatCard label="تخلف‌های باز" value={openViolations.length} hint="نیازمند پیگیری" icon="warning" tone={openViolations.length ? 'danger' : 'ok'} />
        <StatCard label="اعلان‌های خوانده‌نشده" value={unread} hint="اعلان‌های مخصوص حساب شما" icon="bell" tone={unread ? 'warn' : 'ok'} />
      </section>

      <Tabs
        tabs={[
          { id: 'scan', label: 'اسکن بارکد خودرو' },
          { id: 'report', label: 'گزارش تردد خودرو' },
          { id: 'gate', label: 'تردد کامیون' },
          { id: 'violations', label: 'تخلفات', count: openViolations.length },
          { id: 'settings', label: 'تنظیمات حراست' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'scan' ? (
        <div className="tab-panel">
          <SecurityScanTab serverMode={serverMode} onRecorded={bumpRevision} />
        </div>
      ) : null}

      {tab === 'report' ? (
        <div className="tab-panel">
          <VehicleVisitsTab revision={revision} onChanged={bumpRevision} />
        </div>
      ) : null}

      {tab === 'gate' ? (
        <div className="tab-panel">
          {can('security.events.manage') ? (
            <form className="card security-forms" onSubmit={submitGate}>
              <div className="card__head">
                <div>
                  <div className="card__title">ثبت ورود یا خروج کامیون</div>
                  <div className="card__sub">هر رکورد به‌صورت تاریخچه‌ای نگهداری می‌شود.</div>
                </div>
              </div>
              <div className="card__body form-grid">
                <Field label="پلاک کامیون" required><Input value={gate.plate} onChange={(event) => setGate({ ...gate, plate: event.target.value })} placeholder="۱۲ ب ۳۴۵ — ایران ۱۱" /></Field>
                <Field label="نوع تردد" required><Select value={gate.direction} onChange={(event) => setGate({ ...gate, direction: event.target.value as 'entry' | 'exit' })}><option value="entry">ورود</option><option value="exit">خروج</option></Select></Field>
                <Field label="خط / گیت"><Select value={gate.lineId} onChange={(event) => setGate({ ...gate, lineId: event.target.value })}><option value="">بدون تخصیص</option>{data.lines.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.division} — {item.name}</option>)}</Select></Field>
                <Field label="شیفت"><Select value={gate.shiftId} onChange={(event) => setGate({ ...gate, shiftId: event.target.value })}><option value="">بدون تخصیص</option>{data.shifts.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.startTime} تا {item.endTime})</option>)}</Select></Field>
                <Field label="زمان تردد"><Input type="datetime-local" value={gate.occurredAt} onChange={(event) => setGate({ ...gate, occurredAt: event.target.value })} /></Field>
                <Field label="نام راننده"><Input value={gate.driverName} onChange={(event) => setGate({ ...gate, driverName: event.target.value })} maxLength={160} /></Field>
                <Field label="شرکت حمل"><Input value={gate.carrier} onChange={(event) => setGate({ ...gate, carrier: event.target.value })} maxLength={160} /></Field>
                <Field label="نوع بار"><Input value={gate.cargo} onChange={(event) => setGate({ ...gate, cargo: event.target.value })} maxLength={200} /></Field>
                <Field label="مبدأ"><Input value={gate.source} onChange={(event) => setGate({ ...gate, source: event.target.value })} maxLength={120} placeholder="مبدأ حرکت" /></Field>
                <Field label="مقصد"><Input value={gate.destination} onChange={(event) => setGate({ ...gate, destination: event.target.value })} maxLength={120} placeholder="مقصد بار" /></Field>
                <Field label="مسیر"><Input value={gate.route} onChange={(event) => setGate({ ...gate, route: event.target.value })} maxLength={200} placeholder="مسیر یا خط سیر" /></Field>
                <Field label="وضعیت ایکس‌ری"><Select value={gate.xrayStatus} onChange={(event) => setGate({ ...gate, xrayStatus: event.target.value as typeof gate.xrayStatus })}><option value="pending">بررسی نشده</option><option value="clear">سالم</option><option value="flagged">نیازمند بررسی</option><option value="not_required">بدون نیاز</option></Select></Field>
                <Field label="تصاویر پیوست" hint="JPEG، PNG یا WebP؛ حداکثر ۸ مگابایت برای هر تصویر"><Input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setGateFiles(Array.from(event.target.files || []))} /></Field>
                {gateFiles.length ? <div className="field__hint span-2">{toFaDigits(gateFiles.length)} تصویر برای بارگذاری انتخاب شد.</div> : null}
                <Field label="توضیحات"><Input value={gate.notes} onChange={(event) => setGate({ ...gate, notes: event.target.value })} maxLength={1000} /></Field>
                <div className="span-2"><Button type="submit" variant="primary" icon="check">ثبت تردد</Button></div>
              </div>
            </form>
          ) : null}

          <section className="card security-case" style={{ marginBottom: 16 }}>
            <div className="card__head">
              <div>
                <div className="card__title">پرونده یکپارچه پلاک</div>
                <div className="card__sub">جستجوی خودرو، تصویر ثبت‌شده و سوابق تردد و تخلف مرتبط</div>
              </div>
            </div>
            <div className="card__body">
              <SearchField value={query} onChange={(event) => { setQuery(event.target.value); setSelectedVehicle(null); }} placeholder="پلاک، راننده، مالک یا شماره اموال" aria-label="جستجوی پرونده پلاک" />
              {searching ? <div className="tiny muted mt-8">در حال جستجو…</div> : null}
              {vehicles.length > 0 ? (
                <div className="security-search-results">
                  {vehicles.map((vehicle) => (
                    <button type="button" className="security-search-result" key={vehicle.id} onClick={() => setSelectedVehicle(vehicle)}>
                      <PlateBadge plate={vehicle.plate} size="sm" />
                      <span className="grow"><strong>{vehicle.driverName}</strong><small>{vehicle.ownerName}</small></span>
                      <Icon name="chevron-left" size={16} />
                    </button>
                  ))}
                </div>
              ) : null}
              {selectedVehicle ? (
                <div className="security-case-detail">
                  <ProtectedVehiclePhoto vehicleId={selectedVehicle.id} className="security-case-photo" />
                  <div className="grow">
                    <div className="section-title">{formatPlate(selectedVehicle.plate)} — {selectedVehicle.driverName}</div>
                    <div className="small muted">مالک: {selectedVehicle.ownerName} · {selectedVehicle.active ? 'فعال' : 'غیرفعال'}</div>
                    <div className="tiny muted mt-8">تردد: {toFaDigits(filteredCase.events.length)} · تخلف: {toFaDigits(filteredCase.violations.length)}</div>
                  </div>
                </div>
              ) : null}
              {selectedVehicle ? (
                <div className="security-case-records">
                  <div>
                    <strong>آخرین ترددها</strong>
                    {filteredCase.events.slice(0, 8).map((item) => (
                      <div className="security-case-row" key={item.id}>
                        <Badge tone={item.direction === 'entry' ? 'ok' : 'info'}>{item.direction === 'entry' ? 'ورود' : 'خروج'}</Badge>
                        <span>{item.source || '—'} ← {item.destination || '—'}</span>
                        <span className="tiny muted">{formatDateTime(item.occurredAt)}</span>
                        <SecurityAttachmentGallery attachments={item.attachments} compact />
                      </div>
                    ))}
                  </div>
                  <div>
                    <strong>تخلفات</strong>
                    {filteredCase.violations.slice(0, 8).map((item) => (
                      <div className="security-case-row" key={item.id}>
                        <Badge tone={SEVERITY_TONES[item.severity]}>{SEVERITY_LABELS[item.severity]}</Badge>
                        <span>{item.type}</span>
                        <span className="tiny muted">{formatDateTime(item.createdAt)}</span>
                        <SecurityAttachmentGallery attachments={item.attachments} compact />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          <section className="card security-event-report">
            <div className="card__head">
              <div>
                <div className="card__title">گزارش و تاریخچه ورود و خروج کامیون</div>
                <div className="card__sub">جستجو و فیلتر سوابق؛ داده‌ها صفحه‌بندی‌شده از سرور دریافت می‌شوند.</div>
              </div>
            </div>
            <div className="card__body">
              <div className="form-grid security-event-filters">
                <Field label="پلاک"><Input value={eventFilters.plate} onChange={(event) => updateEventFilter('plate', event.target.value)} placeholder="جستجوی پلاک" /></Field>
                <Field label="از تاریخ"><Input type="date" value={eventFilters.from} onChange={(event) => updateEventFilter('from', event.target.value)} /></Field>
                <Field label="تا تاریخ"><Input type="date" value={eventFilters.to} onChange={(event) => updateEventFilter('to', event.target.value)} /></Field>
                <Field label="نوع تردد"><Select value={eventFilters.direction} onChange={(event) => updateEventFilter('direction', event.target.value)}><option value="">همه</option><option value="entry">ورود</option><option value="exit">خروج</option></Select></Field>
                <Field label="خط / گیت"><Select value={eventFilters.lineId} onChange={(event) => updateEventFilter('lineId', event.target.value)}><option value="">همه خطوط</option>{data.lines.map((item) => <option key={item.id} value={item.id}>{item.division} — {item.name}</option>)}</Select></Field>
                <Field label="شیفت"><Select value={eventFilters.shiftId} onChange={(event) => updateEventFilter('shiftId', event.target.value)}><option value="">همه شیفت‌ها</option>{data.shifts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
                <Field label="وضعیت ایکس‌ری"><Select value={eventFilters.xrayStatus} onChange={(event) => updateEventFilter('xrayStatus', event.target.value)}><option value="">همه وضعیت‌ها</option><option value="pending">بررسی نشده</option><option value="clear">سالم</option><option value="flagged">نیازمند بررسی</option><option value="not_required">بدون نیاز</option></Select></Field>
                <Field label="مسیر"><Input value={eventFilters.route} onChange={(event) => updateEventFilter('route', event.target.value)} placeholder="جستجو در مسیر" /></Field>
                <div className="security-filter-reset"><Button size="sm" variant="outline" onClick={() => { setEventFilters({ plate: '', direction: '', lineId: '', shiftId: '', xrayStatus: '', from: '', to: '', route: '' }); setEventPageNumber(1); }}>پاک‌کردن فیلترها</Button></div>
              </div>
              <div className="security-report-count">
                {eventPageLoading ? 'در حال دریافت گزارش…' : `${toFaDigits(eventPage.total)} رکورد · صفحه ${toFaDigits(eventPage.page)} از ${toFaDigits(Math.max(1, Math.ceil(eventPage.total / eventPage.pageSize)))}`}
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>پلاک / راننده</th>
                      <th>تردد</th>
                      <th>خط / شیفت</th>
                      <th>مبدأ و مسیر</th>
                      <th>ایکس‌ری</th>
                      <th>زمان</th>
                      <th>پیوست</th>
                      <th>ثبت‌کننده</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eventPage.events.map((item) => (
                      <tr key={item.id}>
                        <td className="num">{item.plate}<small className="security-report-sub">{item.driverName || '—'}</small></td>
                        <td><Badge tone={item.direction === 'entry' ? 'ok' : 'info'}>{item.direction === 'entry' ? 'ورود' : 'خروج'}</Badge></td>
                        <td>{data.lines.find((lineItem) => lineItem.id === item.lineId)?.name || item.division || '—'}<small className="security-report-sub">{data.shifts.find((shiftItem) => shiftItem.id === item.shiftId)?.name || '—'}</small></td>
                        <td>{item.source || '—'} ← {item.destination || '—'}<small className="security-report-sub">{item.route || 'مسیر ثبت نشده'}</small></td>
                        <td><Badge tone={item.xrayStatus === 'flagged' ? 'danger' : item.xrayStatus === 'pending' ? 'warn' : 'ok'}>{XRAY_LABELS[item.xrayStatus]}</Badge></td>
                        <td className="tiny nowrap">{formatDateTime(item.occurredAt)}</td>
                        <td><SecurityAttachmentGallery attachments={item.attachments} compact /></td>
                        <td className="small">{item.createdByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {eventPage.events.length === 0 ? <div className="empty__text">با فیلترهای انتخاب‌شده رویدادی پیدا نشد.</div> : null}
              </div>
              <div className="security-report-pagination">
                <Button size="sm" variant="outline" disabled={eventPageLoading || eventPage.page <= 1} onClick={() => setEventPageNumber((value) => Math.max(1, value - 1))}>قبلی</Button>
                <span className="small muted">نمایش {toFaDigits(eventPage.events.length)} از {toFaDigits(eventPage.total)} رکورد</span>
                <Button size="sm" variant="outline" disabled={eventPageLoading || eventPage.page >= Math.ceil(eventPage.total / eventPage.pageSize)} onClick={() => setEventPageNumber((value) => value + 1)}>بعدی</Button>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'violations' ? (
        <div className="tab-panel">
          {can('security.violations.manage') ? (
            <form className="card security-forms" onSubmit={submitViolation}>
              <div className="card__head">
                <div>
                  <div className="card__title">ثبت تخلف و هشدار</div>
                  <div className="card__sub">با ثبت تخلف، اعلان داخلی برای مدیران و حراست ارسال می‌شود.</div>
                </div>
              </div>
              <div className="card__body form-grid">
                <Field label="پلاک" required><Input value={violation.plate} onChange={(event) => setViolation({ ...violation, plate: event.target.value })} placeholder="پلاک خودرو یا کامیون" /></Field>
                <Field label="نوع تخلف" required><Input value={violation.type} onChange={(event) => setViolation({ ...violation, type: event.target.value })} maxLength={120} /></Field>
                <Field label="شدت"><Select value={violation.severity} onChange={(event) => setViolation({ ...violation, severity: event.target.value as SecuritySeverity })}><option value="low">کم</option><option value="medium">متوسط</option><option value="high">زیاد</option><option value="critical">بحرانی</option></Select></Field>
                <Field label="شرح تخلف" required className="span-2"><Textarea value={violation.details} onChange={(event) => setViolation({ ...violation, details: event.target.value })} rows={3} maxLength={2000} /></Field>
                <Field label="تصاویر پیوست" hint="JPEG، PNG یا WebP؛ حداکثر ۸ مگابایت برای هر تصویر"><Input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setViolationFiles(Array.from(event.target.files || []))} /></Field>
                {violationFiles.length ? <div className="field__hint span-2">{toFaDigits(violationFiles.length)} تصویر برای بارگذاری انتخاب شد.</div> : null}
                <div className="span-2"><Button type="submit" variant="primary" icon="warning">ثبت تخلف</Button></div>
              </div>
            </form>
          ) : null}

          <section className="card security-lists">
            <div className="card__head">
              <div>
                <div className="card__title">پیگیری تخلفات</div>
                <div className="card__sub">ثبت وضعیت و مشاهده سوابق تخلف</div>
              </div>
              <Badge tone={openViolations.length ? 'danger' : 'ok'}>{toFaDigits(openViolations.length)} باز</Badge>
            </div>
            <div className="card__body security-alert-list">
              {data.violations.slice(0, 30).map((item) => (
                <div className="security-alert" key={item.id}>
                  <Badge tone={SEVERITY_TONES[item.severity]}>{SEVERITY_LABELS[item.severity]}</Badge>
                  <div className="grow">
                    <strong>{item.type} — {item.plate}</strong>
                    <div className="small muted">{item.details}</div>
                    <div className="tiny faint">{formatDateTime(item.createdAt)} · {item.reportedByName}</div>
                    <SecurityAttachmentGallery attachments={item.attachments} compact />
                  </div>
                  <Badge tone={item.status === 'open' ? 'warn' : 'neutral'}>{item.status === 'open' ? 'باز' : 'بسته'}</Badge>
                  {can('security.violations.manage') ? <Button size="sm" variant="ghost" onClick={() => void setViolationStatus(item.id, item.status === 'open' ? 'closed' : 'open')}>{item.status === 'open' ? 'بستن تخلف' : 'بازگشایی'}</Button> : null}
                </div>
              ))}
              {data.violations.length === 0 ? <div className="empty__text">تخلفی برای پیگیری وجود ندارد.</div> : null}
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'settings' ? (
        <div className="tab-panel">
          <section className="grid-2 security-lists">
            <section className="card">
              <div className="card__head"><div><div className="card__title">اعلان‌های داخلی</div><div className="card__sub">اعلان‌های اختصاصی حساب کاربری</div></div></div>
              <div className="card__body security-alert-list">
                {data.notifications.slice(0, 20).map((item) => (
                  <div className={['security-alert', !item.readAt ? 'security-alert--unread' : ''].filter(Boolean).join(' ')} key={item.id}>
                    <Icon name="bell" size={16} />
                    <div className="grow">
                      <strong>{item.title}</strong>
                      <div className="small muted">{item.body}</div>
                      <div className="tiny faint">{formatDateTime(item.createdAt)}</div>
                    </div>
                    {!item.readAt ? <Button size="sm" variant="ghost" onClick={() => void markRead(item.id)}>خواندم</Button> : <Badge tone="neutral">خوانده‌شده</Badge>}
                  </div>
                ))}
                {data.notifications.length === 0 ? <div className="empty__text">اعلانی برای این حساب وجود ندارد.</div> : null}
              </div>
            </section>
            <section className="card">
              <div className="card__head"><div><div className="card__title">تاریخچه تغییرات حراست</div><div className="card__sub">ثبت‌شده در دفتر رویدادهای سامانه</div></div></div>
              <div className="card__body security-alert-list">
                {data.history.slice(0, 20).map((item) => (
                  <div className="security-history-row" key={item.id}>
                    <span className="tiny muted nowrap">{formatDateTime(item.at)}</span>
                    <div className="grow"><strong>{item.userName}</strong><div className="small">{item.description}</div></div>
                  </div>
                ))}
                {data.history.length === 0 ? <div className="empty__text">هنوز تغییری ثبت نشده است.</div> : null}
              </div>
            </section>
          </section>

          {can('security.lines.manage') ? (
            <section className="grid-2 security-lists">
              <section className="card">
                <div className="card__head"><div><div className="card__title">خطوط و تقسیم‌بندی‌های پویا</div><div className="card__sub">خط غیرفعال از فرم ثبت تردد حذف می‌شود ولی سوابق آن حفظ می‌شوند.</div></div></div>
                <div className="card__body">
                  <form className="form-grid" onSubmit={submitLine}>
                    <Field label="نام خط" required><Input value={line.name} onChange={(event) => setLine({ ...line, name: event.target.value })} maxLength={120} placeholder="گیت انبار" /></Field>
                    <Field label="تقسیم‌بندی" required><Input value={line.division} onChange={(event) => setLine({ ...line, division: event.target.value })} maxLength={120} placeholder="محوطه بارگیری" /></Field>
                    <div className="span-2"><Button type="submit" size="sm" icon="plus">افزودن خط</Button></div>
                  </form>
                  <div className="security-config-list">
                    {data.lines.map((item) => (
                      <div className="security-config-row" key={item.id}>
                        <span className="grow"><strong>{item.name}</strong><small>{item.division}</small></span>
                        <Badge tone={item.active ? 'ok' : 'neutral'}>{item.active ? 'فعال' : 'غیرفعال'}</Badge>
                        <Button size="sm" variant="ghost" onClick={() => void toggleLine(item.id, !item.active)}>{item.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</Button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
              <section className="card">
                <div className="card__head"><div><div className="card__title">شیفت‌های حراست</div><div className="card__sub">تعریف ساعت و نام شیفت برای ساختار جاری سازمان</div></div></div>
                <div className="card__body">
                  <form className="form-grid" onSubmit={submitShift}>
                    <Field label="نام شیفت" required><Input value={shift.name} onChange={(event) => setShift({ ...shift, name: event.target.value })} maxLength={120} placeholder="شیفت ویژه" /></Field>
                    <Field label="شروع"><Input type="time" value={shift.startTime} onChange={(event) => setShift({ ...shift, startTime: event.target.value })} /></Field>
                    <Field label="پایان"><Input type="time" value={shift.endTime} onChange={(event) => setShift({ ...shift, endTime: event.target.value })} /></Field>
                    <div className="span-2"><Button type="submit" size="sm" icon="plus">افزودن شیفت</Button></div>
                  </form>
                  <div className="security-config-list">
                    {data.shifts.map((item) => (
                      <div className="security-config-row" key={item.id}>
                        <span className="grow"><strong>{item.name}</strong><small>{item.startTime} تا {item.endTime}</small></span>
                        <Badge tone={item.active ? 'ok' : 'neutral'}>{item.active ? 'فعال' : 'غیرفعال'}</Badge>
                        <Button size="sm" variant="ghost" onClick={() => void toggleShift(item.id, !item.active)}>{item.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</Button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </section>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
