import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../../state/AppStore';
import { api } from '../../lib/api';
import type { SecurityBootstrap, SecuritySeverity, SecurityVehicle } from '../../types';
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
import { Icon } from '../../components/ui/Icon';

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

export function SecurityPage() {
  const { serverMode, can, notify, logExport } = useApp();
  const [data, setData] = useState<SecurityBootstrap>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [vehicles, setVehicles] = useState<SecurityVehicle[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<SecurityVehicle | null>(null);
  const [gate, setGate] = useState({
    plate: '',
    direction: 'entry' as 'entry' | 'exit',
    lineId: '',
    driverName: '',
    carrier: '',
    cargo: '',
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
      notify(error instanceof Error ? error.message : 'دریافت اطلاعات حراست انجام نشد.', 'danger');
    } finally {
      setLoading(false);
    }
  }, [serverMode, notify]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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
        .catch((error: unknown) => notify(error instanceof Error ? error.message : 'جستجوی خودرو انجام نشد.', 'danger'))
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
    try {
      const response = await api.securityPost('/security/events', {
        ...gate,
        occurredAt: new Date(gate.occurredAt).toISOString(),
      });
      setData(response.data);
      setGate((current) => ({ ...current, plate: '', driverName: '', carrier: '', cargo: '', notes: '', occurredAt: localDateTime() }));
      notify('تردد کامیون ثبت شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ثبت تردد انجام نشد.', 'danger');
    }
  };

  const submitViolation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const response = await api.securityPost('/security/violations', violation);
      setData(response.data);
      setViolation({ plate: '', type: 'تردد غیرمجاز', severity: 'medium', details: '' });
      notify('تخلف ثبت و اعلان داخلی ارسال شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ثبت تخلف انجام نشد.', 'danger');
    }
  };

  const setViolationStatus = async (id: string, status: 'open' | 'closed') => {
    try {
      const response = await api.securityPatch(`/security/violations/${encodeURIComponent(id)}/status`, { status });
      setData(response.data);
      notify(status === 'closed' ? 'تخلف بسته شد.' : 'تخلف دوباره باز شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'تغییر وضعیت تخلف انجام نشد.', 'danger');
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
      notify(error instanceof Error ? error.message : 'ثبت خط انجام نشد.', 'danger');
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
      notify(error instanceof Error ? error.message : 'ثبت شیفت انجام نشد.', 'danger');
    }
  };

  const toggleLine = async (id: string, active: boolean) => {
    try {
      const response = await api.securityPatch(`/security/lines/${encodeURIComponent(id)}/active`, { active });
      setData(response.data);
      notify('وضعیت خط به‌روزرسانی شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'تغییر وضعیت خط انجام نشد.', 'danger');
    }
  };

  const toggleShift = async (id: string, active: boolean) => {
    try {
      const response = await api.securityPatch(`/security/shifts/${encodeURIComponent(id)}/active`, { active });
      setData(response.data);
      notify('وضعیت شیفت به‌روزرسانی شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'تغییر وضعیت شیفت انجام نشد.', 'danger');
    }
  };

  const markRead = async (id: string) => {
    try {
      const response = await api.markSecurityNotificationRead(id);
      setData(response.data);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'به‌روزرسانی اعلان انجام نشد.', 'danger');
    }
  };

  const exportEvents = () => {
    exportToExcel(
      'chapar-security-gate-events',
      ['پلاک', 'نوع تردد', 'خط', 'تقسیم‌بندی', 'راننده', 'شرکت حمل', 'بار', 'زمان', 'ثبت‌کننده', 'توضیحات'],
      data.events.map((item) => [
        item.plate,
        item.direction === 'entry' ? 'ورود' : 'خروج',
        data.lines.find((entry) => entry.id === item.lineId)?.name || '—',
        item.division,
        item.driverName,
        item.carrier,
        item.cargo,
        formatDateTime(item.occurredAt),
        item.createdByName,
        item.notes,
      ]),
    );
    logExport(`خروجی گزارش تردد حراست (${toFaDigits(data.events.length)} رکورد)`);
    notify('گزارش تردد آماده شد.', 'ok');
  };

  if (!serverMode) {
    return (
      <>
        <PageHeader title="حراست و کنترل تردد" subtitle="ثبت ورود و خروج کامیون‌ها و پیگیری رویدادهای حفاظتی" />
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
        subtitle="ثبت ورود و خروج کامیون‌ها، پرونده پلاک، تخلفات و تاریخچه حفاظتی"
        actions={<Button size="sm" icon="download" onClick={exportEvents}>گزارش تردد</Button>}
      />

      {loading ? <div className="notice"><Icon name="refresh" size={16} />در حال دریافت اطلاعات حراست…</div> : null}
      <section className="grid-4 security-stats">
        <StatCard label="ورود و خروج امروز" value={todayEvents.length} hint="رویدادهای ثبت‌شده امروز" icon="truck" tone="info" />
        <StatCard label="ورود امروز" value={todayEvents.filter((item) => item.direction === 'entry').length} hint="ورود به محوطه" icon="login" tone="ok" />
        <StatCard label="تخلف‌های باز" value={openViolations.length} hint="نیازمند پیگیری" icon="warning" tone={openViolations.length ? 'danger' : 'ok'} />
        <StatCard label="اعلان‌های خوانده‌نشده" value={unread} hint="اعلان‌های مخصوص حساب شما" icon="bell" tone={unread ? 'warn' : 'ok'} />
      </section>

      <section className="grid-2 security-forms">
        {can('security.events.manage') ? (
          <form className="card" onSubmit={submitGate}>
            <div className="card__head"><div><div className="card__title">ثبت ورود یا خروج کامیون</div><div className="card__sub">هر رکورد به‌صورت تاریخچه‌ای نگهداری می‌شود.</div></div></div>
            <div className="card__body form-grid">
              <Field label="پلاک کامیون" required><Input value={gate.plate} onChange={(event) => setGate({ ...gate, plate: event.target.value })} placeholder="۱۲ ب ۳۴۵ — ایران ۱۱" /></Field>
              <Field label="نوع تردد" required><Select value={gate.direction} onChange={(event) => setGate({ ...gate, direction: event.target.value as 'entry' | 'exit' })}><option value="entry">ورود</option><option value="exit">خروج</option></Select></Field>
              <Field label="خط / گیت"><Select value={gate.lineId} onChange={(event) => setGate({ ...gate, lineId: event.target.value })}><option value="">بدون تخصیص</option>{data.lines.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.division} — {item.name}</option>)}</Select></Field>
              <Field label="زمان تردد"><Input type="datetime-local" value={gate.occurredAt} onChange={(event) => setGate({ ...gate, occurredAt: event.target.value })} /></Field>
              <Field label="نام راننده"><Input value={gate.driverName} onChange={(event) => setGate({ ...gate, driverName: event.target.value })} maxLength={160} /></Field>
              <Field label="شرکت حمل"><Input value={gate.carrier} onChange={(event) => setGate({ ...gate, carrier: event.target.value })} maxLength={160} /></Field>
              <Field label="نوع بار"><Input value={gate.cargo} onChange={(event) => setGate({ ...gate, cargo: event.target.value })} maxLength={200} /></Field>
              <Field label="توضیحات"><Input value={gate.notes} onChange={(event) => setGate({ ...gate, notes: event.target.value })} maxLength={1000} /></Field>
              <div className="span-2"><Button type="submit" variant="primary" icon="check">ثبت تردد</Button></div>
            </div>
          </form>
        ) : null}

        {can('security.violations.manage') ? (
          <form className="card" onSubmit={submitViolation}>
            <div className="card__head"><div><div className="card__title">ثبت تخلف و هشدار</div><div className="card__sub">با ثبت تخلف، اعلان داخلی برای مدیران و حراست ارسال می‌شود.</div></div></div>
            <div className="card__body form-grid">
              <Field label="پلاک" required><Input value={violation.plate} onChange={(event) => setViolation({ ...violation, plate: event.target.value })} placeholder="پلاک خودرو یا کامیون" /></Field>
              <Field label="نوع تخلف" required><Input value={violation.type} onChange={(event) => setViolation({ ...violation, type: event.target.value })} maxLength={120} /></Field>
              <Field label="شدت"><Select value={violation.severity} onChange={(event) => setViolation({ ...violation, severity: event.target.value as SecuritySeverity })}><option value="low">کم</option><option value="medium">متوسط</option><option value="high">زیاد</option><option value="critical">بحرانی</option></Select></Field>
              <Field label="شرح تخلف" required className="span-2"><Textarea value={violation.details} onChange={(event) => setViolation({ ...violation, details: event.target.value })} rows={3} maxLength={2000} /></Field>
              <div className="span-2"><Button type="submit" variant="primary" icon="warning">ثبت تخلف</Button></div>
            </div>
          </form>
        ) : null}
      </section>

      <section className="card security-case" style={{ marginBottom: 16 }}>
        <div className="card__head"><div><div className="card__title">پرونده یکپارچه پلاک</div><div className="card__sub">جستجوی خودرو، تصویر ثبت‌شده و سوابق تردد و تخلف مرتبط</div></div></div>
        <div className="card__body">
          <SearchField value={query} onChange={(event) => { setQuery(event.target.value); setSelectedVehicle(null); }} placeholder="پلاک، راننده، مالک یا شماره اموال" aria-label="جستجوی پرونده پلاک" />
          {searching ? <div className="tiny muted mt-8">در حال جستجو…</div> : null}
          {vehicles.length > 0 ? <div className="security-search-results">{vehicles.map((vehicle) => <button type="button" className="security-search-result" key={vehicle.id} onClick={() => setSelectedVehicle(vehicle)}><PlateBadge plate={vehicle.plate} size="sm" /><span className="grow"><strong>{vehicle.driverName}</strong><small>{vehicle.ownerName}</small></span><Icon name="chevron-left" size={16} /></button>)}</div> : null}
          {selectedVehicle ? (
            <div className="security-case-detail">
              <ProtectedVehiclePhoto vehicleId={selectedVehicle.id} className="security-case-photo" />
              <div className="grow"><div className="section-title">{formatPlate(selectedVehicle.plate)} — {selectedVehicle.driverName}</div><div className="small muted">مالک: {selectedVehicle.ownerName} · {selectedVehicle.active ? 'فعال' : 'غیرفعال'}</div><div className="tiny muted mt-8">تردد: {toFaDigits(filteredCase.events.length)} · تخلف: {toFaDigits(filteredCase.violations.length)}</div></div>
            </div>
          ) : null}
          {selectedVehicle ? <div className="security-case-records"><div><strong>آخرین ترددها</strong>{filteredCase.events.slice(0, 8).map((item) => <div className="security-case-row" key={item.id}><Badge tone={item.direction === 'entry' ? 'ok' : 'info'}>{item.direction === 'entry' ? 'ورود' : 'خروج'}</Badge><span>{item.plate}</span><span className="tiny muted">{formatDateTime(item.occurredAt)}</span></div>)}</div><div><strong>تخلفات</strong>{filteredCase.violations.slice(0, 8).map((item) => <div className="security-case-row" key={item.id}><Badge tone={SEVERITY_TONES[item.severity]}>{SEVERITY_LABELS[item.severity]}</Badge><span>{item.type}</span><span className="tiny muted">{formatDateTime(item.createdAt)}</span></div>)}</div></div> : null}
        </div>
      </section>

      <section className="grid-2 security-lists">
        <section className="card">
          <div className="card__head"><div><div className="card__title">تاریخچه ورود و خروج</div><div className="card__sub">{toFaDigits(data.events.length)} رویداد اخیر</div></div></div>
          <div className="table-wrap"><table className="table"><thead><tr><th>پلاک</th><th>تردد</th><th>خط</th><th>زمان</th><th>ثبت‌کننده</th></tr></thead><tbody>{data.events.slice(0, 30).map((item) => <tr key={item.id}><td className="num">{item.plate}</td><td><Badge tone={item.direction === 'entry' ? 'ok' : 'info'}>{item.direction === 'entry' ? 'ورود' : 'خروج'}</Badge></td><td>{data.lines.find((lineItem) => lineItem.id === item.lineId)?.name || item.division || '—'}</td><td className="tiny nowrap">{formatDateTime(item.occurredAt)}</td><td className="small">{item.createdByName}</td></tr>)}</tbody></table>{data.events.length === 0 ? <div className="empty__text">هنوز ترددی ثبت نشده است.</div> : null}</div>
        </section>
        <section className="card">
          <div className="card__head"><div><div className="card__title">پیگیری تخلفات</div><div className="card__sub">ثبت وضعیت و مشاهده سوابق تخلف</div></div><Badge tone={openViolations.length ? 'danger' : 'ok'}>{toFaDigits(openViolations.length)} باز</Badge></div>
          <div className="card__body security-alert-list">
            {data.violations.slice(0, 30).map((item) => (
              <div className="security-alert" key={item.id}>
                <Badge tone={SEVERITY_TONES[item.severity]}>{SEVERITY_LABELS[item.severity]}</Badge>
                <div className="grow"><strong>{item.type} — {item.plate}</strong><div className="small muted">{item.details}</div><div className="tiny faint">{formatDateTime(item.createdAt)} · {item.reportedByName}</div></div>
                <Badge tone={item.status === 'open' ? 'warn' : 'neutral'}>{item.status === 'open' ? 'باز' : 'بسته'}</Badge>
                {can('security.violations.manage') ? <Button size="sm" variant="ghost" onClick={() => void setViolationStatus(item.id, item.status === 'open' ? 'closed' : 'open')}>{item.status === 'open' ? 'بستن تخلف' : 'بازگشایی'}</Button> : null}
              </div>
            ))}
            {data.violations.length === 0 ? <div className="empty__text">تخلفی برای پیگیری وجود ندارد.</div> : null}
          </div>
        </section>
      </section>

      <section className="grid-2 security-lists">
        <section className="card">
          <div className="card__head"><div><div className="card__title">اعلان‌های داخلی</div><div className="card__sub">اعلان‌های اختصاصی حساب کاربری</div></div></div>
          <div className="card__body security-alert-list">{data.notifications.slice(0, 20).map((item) => <div className={['security-alert', !item.readAt ? 'security-alert--unread' : ''].filter(Boolean).join(' ')} key={item.id}><Icon name="bell" size={16} /><div className="grow"><strong>{item.title}</strong><div className="small muted">{item.body}</div><div className="tiny faint">{formatDateTime(item.createdAt)}</div></div>{!item.readAt ? <Button size="sm" variant="ghost" onClick={() => void markRead(item.id)}>خواندم</Button> : <Badge tone="neutral">خوانده‌شده</Badge>}</div>)}{data.notifications.length === 0 ? <div className="empty__text">اعلانی برای این حساب وجود ندارد.</div> : null}</div>
        </section>
        <section className="card">
          <div className="card__head"><div><div className="card__title">تاریخچه تغییرات حراست</div><div className="card__sub">ثبت‌شده در دفتر رویدادهای سامانه</div></div></div>
          <div className="card__body security-alert-list">{data.history.slice(0, 20).map((item) => <div className="security-history-row" key={item.id}><span className="tiny muted nowrap">{formatDateTime(item.at)}</span><div className="grow"><strong>{item.userName}</strong><div className="small">{item.description}</div></div></div>)}{data.history.length === 0 ? <div className="empty__text">هنوز تغییری ثبت نشده است.</div> : null}</div>
        </section>
      </section>

      {can('security.lines.manage') ? (
        <section className="grid-2 security-lists">
          <section className="card">
            <div className="card__head"><div><div className="card__title">خطوط و تقسیم‌بندی‌های پویا</div><div className="card__sub">خط غیرفعال از فرم ثبت تردد حذف می‌شود ولی سوابق آن حفظ می‌شوند.</div></div></div>
            <div className="card__body"><form className="form-grid" onSubmit={submitLine}><Field label="نام خط" required><Input value={line.name} onChange={(event) => setLine({ ...line, name: event.target.value })} maxLength={120} placeholder="گیت انبار" /></Field><Field label="تقسیم‌بندی" required><Input value={line.division} onChange={(event) => setLine({ ...line, division: event.target.value })} maxLength={120} placeholder="محوطه بارگیری" /></Field><div className="span-2"><Button type="submit" size="sm" icon="plus">افزودن خط</Button></div></form><div className="security-config-list">{data.lines.map((item) => <div className="security-config-row" key={item.id}><span className="grow"><strong>{item.name}</strong><small>{item.division}</small></span><Badge tone={item.active ? 'ok' : 'neutral'}>{item.active ? 'فعال' : 'غیرفعال'}</Badge><Button size="sm" variant="ghost" onClick={() => void toggleLine(item.id, !item.active)}>{item.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</Button></div>)}</div></div>
          </section>
          <section className="card">
            <div className="card__head"><div><div className="card__title">شیفت‌های حراست</div><div className="card__sub">تعریف ساعت و نام شیفت برای ساختار جاری سازمان</div></div></div>
            <div className="card__body"><form className="form-grid" onSubmit={submitShift}><Field label="نام شیفت" required><Input value={shift.name} onChange={(event) => setShift({ ...shift, name: event.target.value })} maxLength={120} placeholder="شیفت ویژه" /></Field><Field label="شروع"><Input type="time" value={shift.startTime} onChange={(event) => setShift({ ...shift, startTime: event.target.value })} /></Field><Field label="پایان"><Input type="time" value={shift.endTime} onChange={(event) => setShift({ ...shift, endTime: event.target.value })} /></Field><div className="span-2"><Button type="submit" size="sm" icon="plus">افزودن شیفت</Button></div></form><div className="security-config-list">{data.shifts.map((item) => <div className="security-config-row" key={item.id}><span className="grow"><strong>{item.name}</strong><small>{item.startTime} تا {item.endTime}</small></span><Badge tone={item.active ? 'ok' : 'neutral'}>{item.active ? 'فعال' : 'غیرفعال'}</Badge><Button size="sm" variant="ghost" onClick={() => void toggleShift(item.id, !item.active)}>{item.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</Button></div>)}</div></div>
          </section>
        </section>
      ) : null}
    </>
  );
}
