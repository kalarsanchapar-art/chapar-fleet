import { useCallback, useState, type FormEvent } from 'react';
import { useApp } from '../../state/AppStore';
import { api } from '../../lib/api';
import type { VehicleGateVisit, VehicleScanResult } from '../../types';
import { formatPlate } from '../../lib/plates';
import { formatDateTime } from '../../lib/dates';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { ProtectedVehiclePhoto } from '../../components/ui/ProtectedVehiclePhoto';
import { Icon } from '../../components/ui/Icon';
import { LiveDate } from '../../components/layout/LiveDate';
import { BarcodeScanner } from './BarcodeScanner';

/* ─────────────────────────────────────────────────────────────
   صفحه اسکن حراست (نسخه ۲٫۰)
   نگهبان فقط بارکد خودرو را اسکن می‌کند؛ در صورت وجود ورود باز،
   اسکن بعدی خروج ثبت می‌شود. زمان‌ها از ساعت سرور می‌آیند و
   پس از ثبت، رکورد قطعی و غیرقابل ویرایش است.
   ───────────────────────────────────────────────────────────── */

type Phase = 'idle' | 'camera' | 'result';

interface RecordedResult {
  direction: 'entry' | 'exit';
  visit: VehicleGateVisit;
  serverTime: string;
}

export function SecurityScanTab({
  serverMode,
  onRecorded,
}: {
  serverMode: boolean;
  onRecorded: () => void;
}) {
  const { can, notify } = useApp();
  const [phase, setPhase] = useState<Phase>('idle');
  const [scan, setScan] = useState<VehicleScanResult | null>(null);
  const [recorded, setRecorded] = useState<RecordedResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [form, setForm] = useState({ source: '', destination: '', notes: '' });

  const mayRecord = can('security.events.manage');

  const lookup = useCallback(async (code: string) => {
    const value = code.trim();
    if (!value) {
      setError('شناسه بارکد را وارد کنید.');
      return;
    }
    setPhase('idle');
    setRecorded(null);
    setScan(null);
    setError('');
    setLoading(true);
    try {
      const result = await api.securityScan(value);
      setScan(result);
      setForm({ source: '', destination: '', notes: '' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'شناسایی خودرو انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  const onDetected = useCallback((code: string) => {
    void lookup(code);
  }, [lookup]);

  const closeScanner = useCallback(() => setPhase('idle'), []);

  const submitManual = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void lookup(manualCode);
  };

  const confirm = async () => {
    if (!scan) return;
    if (!mayRecord) {
      notify('شما مجوز ثبت ورود و خروج خودرو را ندارید.', 'warn');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await api.securityVehicleVisit({
        code: scan.vehicle.barcode,
        source: scan.state === 'outside' ? form.source : '',
        destination: scan.state === 'outside' ? form.destination : '',
        notes: form.notes,
      });
      setRecorded({ direction: result.direction, visit: result.visit, serverTime: result.scan.serverTime });
      setScan(result.scan);
      setManualCode('');
      onRecorded();
      notify(result.direction === 'entry' ? 'ورود خودرو ثبت شد.' : 'خروج خودرو ثبت شد.', 'ok');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت تردد خودرو انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  };

  const startOver = () => {
    setPhase('idle');
    setScan(null);
    setRecorded(null);
    setError('');
    setForm({ source: '', destination: '', notes: '' });
  };

  if (!serverMode) {
    return (
      <div className="notice notice--warn">
        <Icon name="info" size={16} />
        <div>
          ماژول حراست برای اسکن بارکد، سوابق مشترک و ثبت امن اطلاعات به اتصال پایگاه‌داده سرور نیاز دارد.
        </div>
      </div>
    );
  }

  return (
    <>
      <section className="scan-hero card">
        <div className="scan-hero__head">
          <div>
            <div className="card__title">اسکن بارکد خودرو</div>
            <div className="card__sub">
              نگهبان فقط بارکد نصب‌شده روی خودرو را اسکن می‌کند؛ پلاک و مشخصات به‌صورت خودکار نمایش داده می‌شود.
            </div>
          </div>
          <span className="scan-hero__clock">
            <LiveDate />
          </span>
        </div>

        <div className="card__body">
          {phase === 'camera' ? (
            <BarcodeScanner onDetected={onDetected} onClose={closeScanner} />
          ) : null}

          {phase !== 'camera' ? (
            <>
              <button type="button" className="scan-launch" onClick={() => { setError(''); setPhase('camera'); }}>
                <Icon name="camera" size={40} />
                <span className="scan-launch__title">اسکن بارکد خودرو</span>
                <span className="scan-launch__hint">دوربین گوشی را به بارکد روی خودرو نزدیک کنید</span>
              </button>

              <form className="scan-manual" onSubmit={submitManual}>
                <Field
                  label="شناسه بارکد"
                  hint="اگر دوربین در دسترس نیست، شناسه چاپ‌شده زیر بارکد را وارد کنید."
                >
                  <Input
                    value={manualCode}
                    onChange={(event) => setManualCode(event.target.value)}
                    placeholder="CHP…"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </Field>
                <Button type="submit" icon="search" disabled={loading}>
                  {loading ? 'در حال شناسایی…' : 'شناسایی خودرو'}
                </Button>
              </form>
            </>
          ) : null}

          {error ? (
            <div className="notice notice--danger">
              <Icon name="warning" size={16} />
              <div>{error}</div>
            </div>
          ) : null}
        </div>
      </section>

      {recorded ? (
        <section className="card scan-success">
          <div className="card__body">
            <div className="scan-success__icon">
              <Icon name="check" size={36} />
            </div>
            <div className="scan-success__title">
              {recorded.direction === 'entry' ? 'ورود خودرو ثبت شد' : 'خروج خودرو ثبت شد'}
            </div>
            <div className="scan-success__plate">{recorded.visit.plateText || formatPlate(recorded.visit.plate)}</div>
            <div className="small muted">
              زمان ثبت از سرور: {formatDateTime(recorded.serverTime)}
              {recorded.direction === 'exit' && recorded.visit.durationMinutes !== null
                ? ` · مدت حضور: ${recorded.visit.durationMinutes} دقیقه`
                : ''}
            </div>
            <div className="scan-success__actions">
              <Button variant="primary" icon="camera" onClick={startOver}>
                اسکن خودروی بعدی
              </Button>
            </div>
            <div className="tiny faint">
              این رکورد قطعی است؛ ویرایش یا حذف آن برای هیچ کاربری ممکن نیست. در صورت اشتباه، از تب گزارش
              «درخواست اصلاح» ثبت کنید.
            </div>
          </div>
        </section>
      ) : null}

      {scan && !recorded ? (
        <section className="card scan-result">
          <div className="card__body">
            <div className="scan-result__head">
              <ProtectedVehiclePhoto vehicleId={scan.vehicle.id} className="scan-result__photo" />
              <div className="grow">
                <div className="scan-result__plate">{scan.vehicle.plateText || formatPlate(scan.vehicle.plate)}</div>
                <PlateBadge plate={scan.vehicle.plate} size="sm" />
                <div className="small muted">
                  راننده: {scan.vehicle.driverName || '—'} · مالک: {scan.vehicle.ownerName || '—'}
                </div>
              </div>
              <Badge tone={scan.state === 'inside' ? 'ok' : 'neutral'}>
                {scan.state === 'inside' ? 'داخل مجموعه' : 'خارج مجموعه'}
              </Badge>
            </div>

            <div className={['scan-direction', scan.state === 'inside' ? 'scan-direction--exit' : 'scan-direction--entry'].join(' ')}>
              <Icon name={scan.state === 'inside' ? 'logout' : 'login'} size={22} />
              <div>
                <strong>{scan.state === 'inside' ? 'ثبت خروج خودرو' : 'ثبت ورود خودرو'}</strong>
                <div className="small">
                  {scan.state === 'inside'
                    ? 'این خودرو داخل مجموعه است؛ با تأیید، خروج آن ثبت می‌شود.'
                    : 'این خودرو خارج از مجموعه است؛ با تأیید، ورود آن ثبت می‌شود.'}
                </div>
              </div>
            </div>

            {scan.openVisit ? (
              <div className="scan-entry-info">
                <div>
                  <span className="tiny muted">زمان ورود ثبت‌شده</span>
                  <div className="small">{formatDateTime(scan.openVisit.entryAt)}</div>
                </div>
                <div>
                  <span className="tiny muted">ثبت‌کننده ورود</span>
                  <div className="small">{scan.openVisit.entryByName || '—'}</div>
                </div>
                <div>
                  <span className="tiny muted">مبدأ و مقصد</span>
                  <div className="small">
                    {scan.openVisit.source || '—'} ← {scan.openVisit.destination || '—'}
                  </div>
                </div>
              </div>
            ) : null}

            {scan.lastVisit ? (
              <div className="tiny muted">
                آخرین تردد ثبت‌شده: ورود {formatDateTime(scan.lastVisit.entryAt)}
                {scan.lastVisit.exitAt ? ` · خروج ${formatDateTime(scan.lastVisit.exitAt)}` : ' · در حال حضور'}
              </div>
            ) : (
              <div className="tiny muted">این نخستین تردد ثبت‌شده برای این خودرو است.</div>
            )}

            {scan.state === 'outside' ? (
              <div className="form-grid scan-form">
                <Field label="مبدأ">
                  <Input
                    value={form.source}
                    onChange={(event) => setForm({ ...form, source: event.target.value })}
                    placeholder="مبدأ حرکت"
                    list="scan-sources"
                    maxLength={120}
                  />
                  <datalist id="scan-sources">
                    {scan.places.sources.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </Field>
                <Field label="مقصد">
                  <Input
                    value={form.destination}
                    onChange={(event) => setForm({ ...form, destination: event.target.value })}
                    placeholder="مقصد"
                    list="scan-destinations"
                    maxLength={120}
                  />
                  <datalist id="scan-destinations">
                    {scan.places.destinations.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </Field>
                <Field label="توضیحات" className="span-2">
                  <Input
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                    placeholder="توضیح اختیاری"
                    maxLength={1000}
                  />
                </Field>
              </div>
            ) : null}

            <div className="scan-submit">
              <Button
                variant="primary"
                icon={scan.state === 'inside' ? 'logout' : 'login'}
                onClick={() => void confirm()}
                disabled={submitting || !mayRecord}
                block
              >
                {submitting
                  ? 'در حال ثبت…'
                  : scan.state === 'inside'
                    ? 'ثبت خروج خودرو'
                    : 'ثبت ورود خودرو'}
              </Button>
              <Button variant="ghost" icon="close" onClick={startOver} disabled={submitting}>
                انصراف
              </Button>
            </div>
            {!mayRecord ? (
              <div className="tiny muted mt-8">برای ثبت تردد، مجوز «ثبت ورود و خروج کامیون» لازم است.</div>
            ) : null}
            <div className="tiny faint mt-8">
              تاریخ و ساعت از ساعت سرور ثبت می‌شود و قابل انتخاب یا ویرایش نیست.
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
