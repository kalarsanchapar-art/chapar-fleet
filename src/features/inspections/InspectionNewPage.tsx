import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { EquipmentStatus, Inspection, Shift } from '../../types';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { Badge } from '../../components/ui/Badge';
import { StatusSelect } from '../../components/ui/StatusSelect';
import { Icon, type IconName } from '../../components/ui/Icon';
import { SearchField } from '../../components/ui/Field';
import {
  addDaysKey,
  formatDateKey,
  formatDateTime,
  isoFromDateTimeLocal,
  nowDateTimeLocal,
  relativeDayLabel,
} from '../../lib/dates';
import { searchVehicles } from '../../lib/plates';
import {
  EQUIPMENT_ICONS,
  EQUIPMENT_KEYS,
  EQUIPMENT_LABELS,
  SHIFTS,
  equipmentDefects,
  shiftLabel,
} from '../../lib/schedule';
import { toFaDigits } from '../../lib/digits';

interface FormState {
  camera: EquipmentStatus;
  fireExtinguisher: EquipmentStatus;
  lights: EquipmentStatus;
  shift: Shift;
  recordingStart: string;
  recordingEnd: string;
  inspectedAt: string;
  reason: string;
  notes: string;
}

export function InspectionNewPage() {
  const { vehicles, currentUser, today, addInspection, notify, eligibilityFor, summaryFor, can, isPrimaryAdmin } = useApp();
  const [params] = useSearchParams();
  const preselected = params.get('vehicle');

  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(preselected);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Inspection | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [auditReason, setAuditReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<FormState>({
    camera: 'ok',
    fireExtinguisher: 'ok',
    lights: 'ok',
    shift: 'A',
    recordingStart: addDaysKey(today, -7),
    recordingEnd: today,
    inspectedAt: nowDateTimeLocal(),
    reason: '',
    notes: '',
  });

  const selectedVehicle = useMemo(
    () => vehicles.find((vehicle) => vehicle.id === selectedId) ?? null,
    [vehicles, selectedId],
  );

  const results = useMemo(
    () => (query.trim() ? searchVehicles(vehicles, query).slice(0, 5) : []),
    [vehicles, query],
  );

  const eligibility = useMemo(
    () =>
      selectedVehicle
        ? eligibilityFor(selectedVehicle.id, isoFromDateTimeLocal(form.inspectedAt) || undefined)
        : null,
    [selectedVehicle, form.inspectedAt, eligibilityFor],
  );

  const update = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const resetForNextVehicle = () => {
    setDone(null);
    setSelectedId(null);
    setQuery('');
    setErrors({});
    setCurrentPassword('');
    setAuditReason('');
    setForm({
      camera: 'ok',
      fireExtinguisher: 'ok',
      lights: 'ok',
      shift: 'A',
      recordingStart: addDaysKey(today, -7),
      recordingEnd: today,
      inspectedAt: nowDateTimeLocal(),
      reason: '',
      notes: '',
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!selectedVehicle) nextErrors.vehicle = 'ابتدا خودرو را با جستجوی پلاک انتخاب کنید.';
    if (!form.recordingStart) nextErrors.recordingStart = 'تاریخ شروع ضبط الزامی است.';
    if (!form.recordingEnd) nextErrors.recordingEnd = 'تاریخ پایان ضبط الزامی است.';
    if (form.recordingStart && form.recordingEnd && form.recordingStart > form.recordingEnd) {
      nextErrors.recordingEnd = 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.';
    }
    if (!form.inspectedAt) nextErrors.inspectedAt = 'تاریخ و ساعت بازرسی الزامی است.';
    if (eligibility?.reasonRequired && !form.reason.trim()) {
      nextErrors.reason = 'برای بازرسی پیش از موعد یا بازرسی فوق‌العاده، ذکر دلیل الزامی است.';
    }
    if (isPrimaryAdmin && !auditReason.trim()) nextErrors.auditReason = 'دلیل ثبت مدیریتی الزامی است.';
    if (isPrimaryAdmin && !currentPassword) nextErrors.currentPassword = 'برای تأیید هویت، گذرواژه فعلی را وارد کنید.';

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !selectedVehicle) {
      notify('لطفاً خطاهای فرم را برطرف کنید.', 'danger');
      return;
    }

    setSaving(true);
    const result = await addInspection(
      {
        vehicleId: selectedVehicle.id,
        camera: form.camera,
        fireExtinguisher: form.fireExtinguisher,
        lights: form.lights,
        shift: form.shift,
        recordingStart: form.recordingStart,
        recordingEnd: form.recordingEnd,
        inspectedAt: isoFromDateTimeLocal(form.inspectedAt),
        reason: form.reason,
        notes: form.notes,
      },
      isPrimaryAdmin ? { currentPassword, auditReason } : undefined,
    );
    setSaving(false);

    if (!result.ok || !result.inspection) {
      notify(result.message ?? 'ثبت بازرسی انجام نشد.', 'danger');
      return;
    }

    setDone(result.inspection);
    notify('بازرسی با موفقیت ثبت شد و در سابقه خودرو ذخیره گردید.', 'ok');
  };

  /* ── success screen ──────────────────────────────────────── */

  if (done && selectedVehicle) {
    const defects = equipmentDefects(done);
    const nextDue = summaryFor(selectedVehicle.id).nextDueDate;

    return (
      <>
        <PageHeader title="ثبت بازرسی دوره‌ای" subtitle="بازرسی با موفقیت در سابقه خودرو ثبت شد" />
        <div className="card">
          <div className="success-panel">
            <div className="success-panel__icon">
              <Icon name="check" size={30} />
            </div>
            <div className="success-panel__title">بازرسی ثبت شد</div>
            <div className="success-panel__text">
              سابقه بازرسی {done.type === 'early' ? 'فوق‌العاده' : 'دوره‌ای'} برای خودرو{' '}
              {selectedVehicle.driverName} در تاریخ {formatDateTime(done.inspectedAt)} ثبت و به‌صورت دائمی
              نگهداری می‌شود.
            </div>

            <div
              className="flex wrap"
              style={{ justifyContent: 'center', gap: 10, marginTop: 18 }}
            >
              <PlateBadge plate={selectedVehicle.plate} size="md" />
              <Badge tone={defects.length === 0 ? 'ok' : 'danger'}>
                {defects.length === 0 ? 'همه تجهیزات سالم' : `${toFaDigits(defects.length)} تجهیز معیوب`}
              </Badge>
              <Badge tone="neutral">{shiftLabel(done.shift)}</Badge>
            </div>

            {defects.length > 0 ? (
              <div className="notice notice--danger mt-20" style={{ textAlign: 'right' }}>
                <Icon name="warning" size={16} />
                <span>
                  تجهیزات معیوب: {defects.map((key) => EQUIPMENT_LABELS[key]).join('، ')} — نتیجه بازرسی
                  «دارای نقص» ثبت شد و خودرو در فهرست تجهیزات معیوب داشبورد قرار گرفت.
                </span>
              </div>
            ) : null}

            <div className="notice notice--ok mt-14" style={{ textAlign: 'right' }}>
              <Icon name="calendar" size={16} />
              <span>
                {nextDue
                  ? `موعد بازرسی دوره‌ای بعدی این خودرو ${formatDateKey(nextDue)} (${relativeDayLabel(nextDue)}) است.`
                  : 'موعد بازرسی بعدی پس از ثبت بازرسی موفق محاسبه می‌شود.'}
              </span>
            </div>

            <div className="btn-group mt-20" style={{ justifyContent: 'center' }}>
              <Button variant="primary" icon="plus" onClick={resetForNextVehicle}>
                ثبت بازرسی خودروی دیگر
              </Button>
              <Link to={`/vehicles/${selectedVehicle.id}`} className="btn btn--outline">
                <Icon name="eye" size={16} />
                مشاهده پرونده خودرو
              </Link>
              <Link to="/" className="btn btn--ghost">
                بازگشت به داشبورد
              </Link>
            </div>
          </div>
        </div>
      </>
    );
  }

  /* ── form ────────────────────────────────────────────────── */

  const disabledSubmit = !selectedVehicle;

  return (
    <>
      <PageHeader
        title="ثبت بازرسی دوره‌ای"
        subtitle="ابتدا پلاک خودرو را جستجو کنید؛ سامانه سابقه و موعد بازرسی را بررسی می‌کند."
        actions={
          <Link to="/inspections" className="btn btn--outline btn--sm">
            <Icon name="history" size={15} />
            سوابق بازرسی
          </Link>
        }
      />

      <div className="grid-dash">
        <form onSubmit={handleSubmit} noValidate>
          <div className="card">
            <div className="inspection-form__section">
              <div className="inspection-form__legend">
                <span className="inspection-form__legend-num">۱</span>
                شناسایی خودرو با جستجوی پلاک
              </div>

              {selectedVehicle ? (
                <div className="flex between wrap" style={{ gap: 14 }}>
                  <div className="flex wrap" style={{ gap: 14 }}>
                    <PlateBadge plate={selectedVehicle.plate} size="md" />
                    <div>
                      <div className="table__cell-strong">{selectedVehicle.driverName}</div>
                      <div className="tiny muted">{selectedVehicle.ownerName}</div>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="search"
                    onClick={() => {
                      setSelectedId(null);
                      setQuery('');
                    }}
                  >
                    تغییر خودرو
                  </Button>
                </div>
              ) : (
                <>
                  <SearchField
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="پلاک خودرو را وارد کنید: ۱۲ ب ۳۴۵ یا 12ب345"
                    aria-label="جستجوی پلاک خودرو"
                    autoFocus
                  />
                  {errors.vehicle ? <div className="field__error mt-8">{errors.vehicle}</div> : null}

                  {results.length > 0 ? (
                    <div className="plate-results">
                      {results.map((vehicle) => (
                        <button
                          key={vehicle.id}
                          type="button"
                          className="plate-result"
                          onClick={() => {
                            setSelectedId(vehicle.id);
                            setErrors({});
                          }}
                        >
                          <PlateBadge plate={vehicle.plate} size="sm" />
                          <div className="plate-result__main">
                            <div className="plate-result__name">{vehicle.driverName}</div>
                            <div className="plate-result__meta">
                              مالک: {vehicle.ownerName} — دوربین {vehicle.cameraAsset}
                            </div>
                          </div>
                          <Icon name="chevron-left" size={16} />
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {query.trim().length >= 3 && results.length === 0 ? (
                    <div className="notice notice--warn mt-14">
                      <Icon name="warning" size={16} />
                      <div>
                        <div className="notice__title">خودرویی با این پلاک یافت نشد</div>
                        <div>
                          برای ثبت بازرسی، ابتدا خودرو باید در ناوگان ثبت شود.
                        </div>
                        <Link
                          to={`/vehicles?register=1&plate=${encodeURIComponent(query)}`}
                          className="btn btn--primary btn--sm mt-8"
                        >
                          <Icon name="plus" size={14} />
                          ثبت خودروی جدید
                        </Link>
                      </div>
                    </div>
                  ) : null}
                </>
              )}

              {eligibility ? (
                <div className={`notice notice--${eligibility.tone === 'ok' ? 'ok' : eligibility.tone} mt-14`}>
                  <Icon
                    name={eligibility.kind === 'duplicate' ? 'warning' : eligibility.kind === 'early' ? 'clock' : 'info'}
                    size={16}
                  />
                  <div>
                    <div className="notice__title">
                      {eligibility.kind === 'duplicate'
                        ? 'بازرسی تکراری در همین روز'
                        : eligibility.kind === 'early'
                          ? 'بازرسی پیش از موعد'
                          : eligibility.kind === 'first'
                            ? 'نخستین بازرسی خودرو'
                            : 'موعد بازرسی فرا رسیده است'}
                    </div>
                    <div>{eligibility.message}</div>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="inspection-form__section">
              <div className="inspection-form__legend">
                <span className="inspection-form__legend-num">۲</span>
                وضعیت تجهیزات خودرو
              </div>
              <div className="equipment-grid">
                {EQUIPMENT_KEYS.map((key) => (
                  <div className="equipment-item" key={key}>
                    <div className="equipment-item__head">
                      <Icon name={EQUIPMENT_ICONS[key] as IconName} size={16} />
                      {EQUIPMENT_LABELS[key]}
                    </div>
                    <StatusSelect
                      value={form[key]}
                      onChange={(status) => update({ [key]: status } as Partial<FormState>)}
                      label={EQUIPMENT_LABELS[key]}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="inspection-form__section">
              <div className="inspection-form__legend">
                <span className="inspection-form__legend-num">۳</span>
                شیفت کاری
              </div>
              <div className="segmented segmented--block" role="radiogroup" aria-label="شیفت کاری">
                {SHIFTS.map((shift) => (
                  <button
                    key={shift.value}
                    type="button"
                    role="radio"
                    aria-checked={form.shift === shift.value}
                    className={['segmented__opt', form.shift === shift.value ? 'segmented__opt--active' : '']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => update({ shift: shift.value })}
                  >
                    {shift.label} <span className="tiny faint">({shift.hours})</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="inspection-form__section">
              <div className="inspection-form__legend">
                <span className="inspection-form__legend-num">۴</span>
                بازه ضبط دوربین
              </div>
              <div className="form-grid">
                <Field
                  label="تاریخ شروع ضبط"
                  required
                  error={errors.recordingStart}
                  hint={form.recordingStart ? formatDateKey(form.recordingStart) : undefined}
                >
                  <Input
                    type="date"
                    value={form.recordingStart}
                    onChange={(event) => update({ recordingStart: event.target.value })}
                    invalid={Boolean(errors.recordingStart)}
                  />
                </Field>
                <Field
                  label="تاریخ پایان ضبط"
                  required
                  error={errors.recordingEnd}
                  hint={form.recordingEnd ? formatDateKey(form.recordingEnd) : undefined}
                >
                  <Input
                    type="date"
                    value={form.recordingEnd}
                    onChange={(event) => update({ recordingEnd: event.target.value })}
                    invalid={Boolean(errors.recordingEnd)}
                  />
                </Field>
              </div>
            </div>

            <div className="inspection-form__section">
              <div className="inspection-form__legend">
                <span className="inspection-form__legend-num">۵</span>
                تاریخ و ساعت بازرسی
              </div>
              <div className="form-grid">
                <Field
                  label="تاریخ و ساعت بازرسی"
                  required
                  error={errors.inspectedAt}
                  hint={
                    form.inspectedAt
                      ? formatDateTime(isoFromDateTimeLocal(form.inspectedAt) || new Date().toISOString())
                      : undefined
                  }
                >
                  <Input
                    type="datetime-local"
                    value={form.inspectedAt}
                    onChange={(event) => update({ inspectedAt: event.target.value })}
                    invalid={Boolean(errors.inspectedAt)}
                  />
                </Field>
                <Field label="کارشناس بازرسی‌کننده" hint="به‌صورت خودکار از حساب کاربری شما ثبت می‌شود">
                  <Input value={currentUser?.fullName ?? ''} readOnly disabled />
                </Field>
              </div>
            </div>

            <div className="inspection-form__section">
              <div className="inspection-form__legend">
                <span className="inspection-form__legend-num">۶</span>
                دلیل بازرسی و توضیحات
              </div>
              <div className="form-grid">
                <Field
                  label="دلیل بازرسی پیش از موعد / فوق‌العاده"
                  required={Boolean(eligibility?.reasonRequired)}
                  error={errors.reason}
                  className="span-2"
                  hint={
                    eligibility?.reasonRequired
                      ? 'این بازرسی پیش از موعد تعیین‌شده یا تکراری است؛ ذکر دلیل الزامی است.'
                      : 'در بازرسی دوره‌ای عادی، تکمیل این فیلد اختیاری است.'
                  }
                >
                  <Textarea
                    value={form.reason}
                    onChange={(event) => update({ reason: event.target.value })}
                    placeholder="مثال: بازرسی زودهنگام پیش از اعزام بار به مقصد اصفهان"
                    invalid={Boolean(errors.reason)}
                  />
                </Field>
                <Field label="توضیحات بازرس" className="span-2">
                  <Textarea
                    value={form.notes}
                    onChange={(event) => update({ notes: event.target.value })}
                    placeholder="مشاهدات، وضعیت تجهیزات یا اقدام انجام‌شده"
                  />
                </Field>
              </div>
            </div>

            {isPrimaryAdmin ? (
              <div className="inspection-form__section">
                <div className="inspection-form__legend">
                  <span className="inspection-form__legend-num">۷</span>
                  ثبت مدیریتی محرمانه
                </div>
                <div className="notice notice--warn mb-14">
                  ثبت این بازرسی در تاریخچه محرمانه ثبت می‌شود؛ برای تأیید دوباره هویت، گذرواژه فعلی و دلیل مدیریتی لازم است.
                </div>
                <div className="form-grid">
                  <Field label="دلیل ثبت مدیریتی" required error={errors.auditReason} className="span-2">
                    <Textarea
                      value={auditReason}
                      onChange={(event) => setAuditReason(event.target.value)}
                      placeholder="علت ثبت این بازرسی از سوی مدیر اصلی"
                      invalid={Boolean(errors.auditReason)}
                    />
                  </Field>
                  <Field label="گذرواژه فعلی مدیر اصلی" required error={errors.currentPassword}>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      invalid={Boolean(errors.currentPassword)}
                    />
                  </Field>
                </div>
              </div>
            ) : null}

            <div className="modal__foot" style={{ borderRadius: '0 0 var(--radius) var(--radius)' }}>
              <Link to="/" className="btn btn--ghost">
                انصراف
              </Link>
              <Button
                type="submit"
                variant="primary"
                icon="check"
                disabled={disabledSubmit || !can('inspections.create') || saving}
              >
                {saving ? 'در حال ثبت…' : eligibility?.reasonRequired ? 'ثبت بازرسی فوق‌العاده' : 'ثبت بازرسی دوره‌ای'}
              </Button>
            </div>
          </div>
        </form>

        <aside className="stack-16">
          {selectedVehicle && eligibility ? (
            <div className="card">
              <div className="card__head">
                <div className="card__title">وضعیت زمان‌بندی</div>
              </div>
              <div className="card__body">
                <div className="kv" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
                  <div className="kv__item">
                    <span className="kv__label">آخرین بازرسی ثبت‌شده</span>
                    <span className="kv__value">
                      {eligibility.summary.lastInspection
                        ? formatDateTime(eligibility.summary.lastInspection.inspectedAt)
                        : 'بدون سابقه'}
                    </span>
                  </div>
                  <div className="kv__item">
                    <span className="kv__label">آخرین بازرسی موفق</span>
                    <span className="kv__value">
                      {eligibility.summary.lastSuccessful
                        ? formatDateTime(eligibility.summary.lastSuccessful.inspectedAt)
                        : 'بدون سابقه'}
                    </span>
                  </div>
                  <div className="kv__item">
                    <span className="kv__label">موعد مجاز بازرسی بعدی</span>
                    <span className="kv__value">
                      {eligibility.summary.nextDueDate ? formatDateKey(eligibility.summary.nextDueDate) : '—'}
                    </span>
                  </div>
                  <div className="kv__item">
                    <span className="kv__label">تجهیزات معیوب فعلی</span>
                    <span className="kv__value">
                      {eligibility.summary.defects.length === 0
                        ? 'ندارد'
                        : eligibility.summary.defects.map((key) => EQUIPMENT_LABELS[key]).join('، ')}
                    </span>
                  </div>
                </div>
                <Link
                  to={`/vehicles/${selectedVehicle.id}`}
                  className="btn btn--outline btn--sm btn--block mt-14"
                >
                  مشاهده پرونده کامل خودرو
                </Link>
              </div>
            </div>
          ) : null}

          <div className="card">
            <div className="card__head">
              <div className="card__title">قواعد ثبت بازرسی</div>
            </div>
            <div className="card__body">
              <ul className="flex-col" style={{ gap: 12 }}>
                <li className="flex" style={{ alignItems: 'flex-start' }}>
                  <span className="badge badge--info">۱</span>
                  <span className="small">در هر روز، فقط یک بازرسی دوره‌ای عادی برای هر خودرو مجاز است.</span>
                </li>
                <li className="flex" style={{ alignItems: 'flex-start' }}>
                  <span className="badge badge--info">۲</span>
                  <span className="small">
                    موعد بازرسی بعدی دقیقاً ۷ روز پس از آخرین بازرسی موفق محاسبه می‌شود.
                  </span>
                </li>
                <li className="flex" style={{ alignItems: 'flex-start' }}>
                  <span className="badge badge--info">۳</span>
                  <span className="small">بازرسی پیش از موعد یا تکراری، فقط با ذکر دلیل الزامی ثبت می‌شود.</span>
                </li>
                <li className="flex" style={{ alignItems: 'flex-start' }}>
                  <span className="badge badge--info">۴</span>
                  <span className="small">
                    هر بازرسی به‌صورت دائمی نگهداری می‌شود؛ سوابق قابل ویرایش یا حذف نیستند.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
