import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../state/AppStore';
import { api } from '../../lib/api';
import type {
  VehicleGateVisit,
  VehicleVisitCorrection,
  VehicleVisitPage,
} from '../../types';
import { formatDateTime } from '../../lib/dates';
import { toFaDigits } from '../../lib/digits';
import { exportToExcel } from '../../lib/export';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { Icon } from '../../components/ui/Icon';
import { Pagination } from '../../components/ui/Pagination';

/* ─────────────────────────────────────────────────────────────
   گزارش تردد خودروها (نسخه ۲٫۰)
   سوابق فقط خواندنی هستند؛ اصلاح فقط با «درخواست اصلاح» و بررسی
   مجوزدار ثبت می‌شود و رکورد اصلی تغییر نمی‌کند.
   ───────────────────────────────────────────────────────────── */

const EMPTY_FILTERS = { plate: '', status: '', from: '', to: '', source: '', destination: '' };
const PAGE_SIZE = 20;

const CORRECTION_LABELS: Record<VehicleVisitCorrection['status'], string> = {
  pending: 'در انتظار بررسی',
  approved: 'تأییدشده',
  rejected: 'ردشده',
};

const CORRECTION_TONES: Record<VehicleVisitCorrection['status'], 'warn' | 'ok' | 'danger'> = {
  pending: 'warn',
  approved: 'ok',
  rejected: 'danger',
};

function durationLabel(visit: VehicleGateVisit): string {
  if (visit.durationMinutes === null) return 'در حال حضور';
  const hours = Math.floor(visit.durationMinutes / 60);
  const minutes = visit.durationMinutes % 60;
  if (hours > 0) return `${toFaDigits(hours)} ساعت و ${toFaDigits(minutes)} دقیقه`;
  return `${toFaDigits(minutes)} دقیقه`;
}

export function VehicleVisitsTab({ revision, onChanged }: { revision: number; onChanged: () => void }) {
  const { can, notify, logExport } = useApp();
  const [page, setPage] = useState<VehicleVisitPage | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [inside, setInside] = useState<VehicleGateVisit[]>([]);
  const [corrections, setCorrections] = useState<VehicleVisitCorrection[]>([]);
  const [correctionTarget, setCorrectionTarget] = useState<VehicleGateVisit | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [reviewTarget, setReviewTarget] = useState<VehicleVisitCorrection | null>(null);
  const [reviewStatus, setReviewStatus] = useState<'approved' | 'rejected'>('approved');
  const [reviewNote, setReviewNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [localRevision, setLocalRevision] = useState(0);

  const mayRecord = can('security.events.manage');
  const mayReview = can('security.review');

  const refresh = useCallback(() => setLocalRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .securityVehicleVisits({ ...filters, page: pageNumber, pageSize: PAGE_SIZE })
      .then((response) => {
        if (active) setPage(response);
      })
      .catch((error: unknown) => {
        if (active) notify(error instanceof Error ? error.message : 'دریافت گزارش تردد انجام نشد.', 'danger');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, pageNumber, revision, localRevision, notify]);

  useEffect(() => {
    let active = true;
    api
      .securityInsideVehicles()
      .then((response) => {
        if (active) setInside(response.visits);
      })
      .catch(() => {
        /* گزارش حاضرین جدا از جدول نمایش داده می‌شود */
      });
    return () => {
      active = false;
    };
  }, [revision, localRevision]);

  useEffect(() => {
    let active = true;
    api
      .securityVehicleCorrections({})
      .then((response) => {
        if (active) setCorrections(response.requests);
      })
      .catch(() => {
        /* درخواست‌های اصلاح در صورت نبود دسترسی خالی می‌مانند */
      });
    return () => {
      active = false;
    };
  }, [revision, localRevision]);

  const pageCount = useMemo(
    () => Math.max(1, Math.ceil((page?.total ?? 0) / (page?.pageSize ?? PAGE_SIZE))),
    [page],
  );

  const updateFilter = (key: keyof typeof filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPageNumber(1);
  };

  const exportVisits = async () => {
    setExporting(true);
    try {
      const pageSize = 200;
      const first = await api.securityVehicleVisits({ ...filters, page: 1, pageSize });
      const visits = [...first.visits];
      const totalPages = Math.ceil(first.total / first.pageSize);
      for (let index = 2; index <= totalPages; index += 1) {
        const next = await api.securityVehicleVisits({ ...filters, page: index, pageSize });
        visits.push(...next.visits);
      }
      exportToExcel(
        'chapar-vehicle-visits',
        [
          'پلاک',
          'شناسه بارکد',
          'راننده',
          'مبدأ',
          'مقصد',
          'زمان ورود',
          'زمان خروج',
          'مدت حضور',
          'ثبت‌کننده ورود',
          'ثبت‌کننده خروج',
          'وضعیت',
        ],
        visits.map((visit) => [
          visit.plateText,
          visit.barcode,
          visit.driverName,
          visit.source,
          visit.destination,
          formatDateTime(visit.entryAt),
          visit.exitAt ? formatDateTime(visit.exitAt) : '—',
          visit.durationMinutes === null ? 'در حال حضور' : `${visit.durationMinutes} دقیقه`,
          visit.entryByName,
          visit.exitByName,
          visit.status === 'inside' ? 'داخل مجموعه' : 'خارج مجموعه',
        ]),
      );
      logExport(`خروجی کامل گزارش تردد خودروها (${toFaDigits(visits.length)} رکورد)`);
      notify('گزارش تردد خودروها آماده شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'خروجی گزارش انجام نشد.', 'danger');
    } finally {
      setExporting(false);
    }
  };

  const exitVisit = async (visit: VehicleGateVisit) => {
    setSaving(true);
    try {
      await api.securityVehicleExit(visit.id);
      notify(`خروج خودرو ${visit.plateText} ثبت شد.`, 'ok');
      refresh();
      onChanged();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ثبت خروج انجام نشد.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const submitCorrection = async () => {
    if (!correctionTarget) return;
    setSaving(true);
    try {
      await api.securityCreateVehicleCorrection(correctionTarget.id, correctionReason);
      notify('درخواست اصلاح ثبت شد؛ رکورد اصلی تغییر نکرد.', 'ok');
      setCorrectionTarget(null);
      setCorrectionReason('');
      refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ثبت درخواست اصلاح انجام نشد.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const submitReview = async () => {
    if (!reviewTarget) return;
    setSaving(true);
    try {
      await api.securityReviewVehicleCorrection(reviewTarget.id, reviewStatus, reviewNote);
      notify('نتیجه بررسی درخواست اصلاح ثبت شد.', 'ok');
      setReviewTarget(null);
      setReviewNote('');
      refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ثبت نتیجه بررسی انجام نشد.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="card security-event-report" style={{ marginBottom: 16 }}>
        <div className="card__head">
          <div>
            <div className="card__title">خودروهای حاضر در مجموعه</div>
            <div className="card__sub">
              {toFaDigits(inside.length)} خودرو داخل مجموعه است؛ خروج با زمان سرور ثبت می‌شود.
            </div>
          </div>
          <Button size="sm" icon="download" onClick={() => void exportVisits()} disabled={exporting}>
            {exporting ? 'در حال آماده‌سازی…' : 'خروجی گزارش'}
          </Button>
        </div>
        <div className="card__body">
          {inside.length === 0 ? (
            <div className="empty__text">همین حالا خودرویی داخل مجموعه نیست.</div>
          ) : (
            <div className="security-config-list">
              {inside.slice(0, 30).map((visit) => (
                <div className="security-config-row" key={visit.id}>
                  <span className="grow">
                    <strong>{visit.plateText}</strong>
                    <small>
                      ورود: {formatDateTime(visit.entryAt)} · ثبت‌کننده: {visit.entryByName}
                    </small>
                  </span>
                  <Badge tone="ok">{durationLabel(visit)}</Badge>
                  {mayRecord ? (
                    <Button
                      size="sm"
                      variant="outline"
                      icon="logout"
                      onClick={() => void exitVisit(visit)}
                      disabled={saving}
                    >
                      ثبت خروج
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="card security-event-report" style={{ marginBottom: 16 }}>
        <div className="card__head">
          <div>
            <div className="card__title">گزارش تردد خودروها</div>
            <div className="card__sub">
              سوابق ورود و خروج قطعی هستند؛ جستجو با پلاک یا شناسه بارکد انجام می‌شود.
            </div>
          </div>
        </div>
        <div className="card__body">
          <div className="form-grid security-event-filters">
            <Field label="پلاک یا شناسه بارکد">
              <Input
                value={filters.plate}
                onChange={(event) => updateFilter('plate', event.target.value)}
                placeholder="۱۲ ب ۳۴۵ یا CHP…"
              />
            </Field>
            <Field label="وضعیت">
              <Select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}>
                <option value="">همه</option>
                <option value="inside">داخل مجموعه</option>
                <option value="exited">خارج‌شده</option>
              </Select>
            </Field>
            <Field label="از تاریخ ورود">
              <Input type="date" value={filters.from} onChange={(event) => updateFilter('from', event.target.value)} />
            </Field>
            <Field label="تا تاریخ ورود">
              <Input type="date" value={filters.to} onChange={(event) => updateFilter('to', event.target.value)} />
            </Field>
            <Field label="مبدأ">
              <Input
                value={filters.source}
                onChange={(event) => updateFilter('source', event.target.value)}
                placeholder="جستجوی مبدأ"
              />
            </Field>
            <Field label="مقصد">
              <Input
                value={filters.destination}
                onChange={(event) => updateFilter('destination', event.target.value)}
                placeholder="جستجوی مقصد"
              />
            </Field>
            <div className="security-filter-reset">
              <Button size="sm" variant="outline" onClick={() => { setFilters(EMPTY_FILTERS); setPageNumber(1); }}>
                پاک‌کردن فیلترها
              </Button>
            </div>
          </div>

          <div className="security-report-count">
            {loading
              ? 'در حال دریافت گزارش…'
              : `${toFaDigits(page?.total ?? 0)} رکورد · ${toFaDigits(page?.stats.insideCount ?? 0)} خودرو داخل مجموعه`}
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>پلاک / راننده</th>
                  <th>شناسه بارکد</th>
                  <th>ورود</th>
                  <th>خروج</th>
                  <th>مدت حضور</th>
                  <th>مبدأ ← مقصد</th>
                  <th>ثبت‌کنندگان</th>
                  <th>وضعیت</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(page?.visits ?? []).map((visit) => (
                  <tr key={visit.id}>
                    <td className="num">
                      {visit.plateText}
                      <small className="security-report-sub">{visit.driverName || '—'}</small>
                    </td>
                    <td className="num tiny">{visit.barcode}</td>
                    <td className="tiny nowrap">{formatDateTime(visit.entryAt)}</td>
                    <td className="tiny nowrap">{visit.exitAt ? formatDateTime(visit.exitAt) : '—'}</td>
                    <td className="tiny nowrap">{durationLabel(visit)}</td>
                    <td>
                      {visit.source || '—'} ← {visit.destination || '—'}
                    </td>
                    <td className="tiny">
                      {visit.entryByName || '—'}
                      <small className="security-report-sub">{visit.exitByName || '—'}</small>
                    </td>
                    <td>
                      <Badge tone={visit.status === 'inside' ? 'ok' : 'neutral'}>
                        {visit.status === 'inside' ? 'داخل مجموعه' : 'خارج‌شده'}
                      </Badge>
                    </td>
                    <td className="tiny">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="warning"
                        onClick={() => { setCorrectionTarget(visit); setCorrectionReason(''); }}
                      >
                        درخواست اصلاح
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(page?.visits.length ?? 0) === 0 && !loading ? (
              <div className="empty__text">با فیلترهای انتخاب‌شده ترددی پیدا نشد.</div>
            ) : null}
          </div>

          <Pagination
            page={page?.page ?? 1}
            pageCount={pageCount}
            total={page?.total ?? 0}
            pageSize={page?.pageSize ?? PAGE_SIZE}
            onPageChange={setPageNumber}
            unit="تردد"
          />
        </div>
      </section>

      <section className="card security-event-report">
        <div className="card__head">
          <div>
            <div className="card__title">درخواست‌های اصلاح تردد</div>
            <div className="card__sub">
              رکورد اصلی هیچ‌گاه تغییر نمی‌کند؛ فقط درخواست و نتیجه بررسی نگهداری می‌شود.
            </div>
          </div>
          {mayReview ? <Badge tone="info">بررسی مجوزدار</Badge> : null}
        </div>
        <div className="card__body">
          {corrections.length === 0 ? (
            <div className="empty__text">درخواست اصلاحی ثبت نشده است.</div>
          ) : (
            <div className="security-alert-list">
              {corrections.map((request) => (
                <div className="security-alert" key={request.id}>
                  <Badge tone={CORRECTION_TONES[request.status]}>{CORRECTION_LABELS[request.status]}</Badge>
                  <div className="grow">
                    <strong>{request.plateText || '—'}</strong>
                    <div className="small">دلیل: {request.reason}</div>
                    <div className="tiny faint">
                      {request.requestedByName} · {formatDateTime(request.createdAt)} · ورود{' '}
                      {request.entryAt ? formatDateTime(request.entryAt) : '—'} · خروج{' '}
                      {request.exitAt ? formatDateTime(request.exitAt) : '—'}
                    </div>
                    {request.reviewedAt ? (
                      <div className="tiny faint">
                        بررسی‌کننده: {request.reviewedByName} · {formatDateTime(request.reviewedAt)}
                        {request.reviewNote ? ` · ${request.reviewNote}` : ''}
                      </div>
                    ) : null}
                  </div>
                  {mayReview && request.status === 'pending' ? (
                    <div className="flex gap-6">
                      <Button
                        size="sm"
                        variant="outline"
                        icon="check"
                        onClick={() => { setReviewTarget(request); setReviewStatus('approved'); setReviewNote(''); }}
                      >
                        تأیید
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="close"
                        onClick={() => { setReviewTarget(request); setReviewStatus('rejected'); setReviewNote(''); }}
                      >
                        رد
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
          {!mayReview ? (
            <div className="tiny muted mt-8">
              <Icon name="info" size={13} /> بررسی درخواست اصلاح نیازمند مجوز «بررسی درخواست اصلاح تردد خودرو» است.
            </div>
          ) : null}
        </div>
      </section>

      <Modal
        open={Boolean(correctionTarget)}
        title="درخواست اصلاح رکورد تردد"
        subtitle={correctionTarget ? `${correctionTarget.plateText} — ورود ${formatDateTime(correctionTarget.entryAt)}` : ''}
        onClose={() => setCorrectionTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCorrectionTarget(null)}>
              انصراف
            </Button>
            <Button variant="primary" icon="warning" onClick={() => void submitCorrection()} disabled={saving}>
              {saving ? 'در حال ثبت…' : 'ثبت درخواست'}
            </Button>
          </>
        }
      >
        <div className="form-grid">
          <Field
            label="دلیل درخواست اصلاح"
            required
            className="span-2"
            hint="رکورد اصلی تغییر نمی‌کند؛ این درخواست با تاریخچه برای بررسی مدیر ثبت می‌شود."
          >
            <Textarea
              rows={4}
              value={correctionReason}
              onChange={(event) => setCorrectionReason(event.target.value)}
              maxLength={2000}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(reviewTarget)}
        title={reviewStatus === 'approved' ? 'تأیید درخواست اصلاح' : 'رد درخواست اصلاح'}
        subtitle={reviewTarget ? `${reviewTarget.plateText} — ${reviewTarget.requestedByName}` : ''}
        onClose={() => setReviewTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReviewTarget(null)}>
              انصراف
            </Button>
            <Button
              variant={reviewStatus === 'approved' ? 'primary' : 'danger'}
              icon={reviewStatus === 'approved' ? 'check' : 'close'}
              onClick={() => void submitReview()}
              disabled={saving}
            >
              {saving ? 'در حال ثبت…' : reviewStatus === 'approved' ? 'ثبت تأیید' : 'ثبت رد'}
            </Button>
          </>
        }
      >
        <div className="form-grid">
          <Field label="توضیح بررسی (اختیاری)" className="span-2">
            <Textarea
              rows={3}
              value={reviewNote}
              onChange={(event) => setReviewNote(event.target.value)}
              maxLength={1000}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
