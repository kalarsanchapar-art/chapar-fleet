import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';
import { api } from '../../lib/api';
import { tehranTodayKey } from '../../lib/guest';
import {
  isValidIranianMobile,
  isValidIranianNationalId,
  normalizeIranianDigits,
  normalizeIranianMobile,
  normalizeNationalIdInput,
} from '../../lib/guest-registration';
import type { GuestEntryInfo, GuestRegistrationPayload } from '../../types';

const DEFAULT_COMPANY = 'شرکت کالا رسان چاپار';
const DEFAULT_SYSTEM = 'سامانه پایش ناوگان';
const INITIAL_FORM: GuestRegistrationPayload = {
  firstName: '',
  lastName: '',
  nationalId: '',
  mobile: '',
  organization: '',
  visitReason: '',
  hostUnit: '',
  visitDate: '',
  visitTime: '',
  notes: '',
};

export function GuestRegistrationPage() {
  const [info, setInfo] = useState<GuestEntryInfo | null>(null);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [form, setForm] = useState<GuestRegistrationPayload>(INITIAL_FORM);
  const [website, setWebsite] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    api.guestInfo()
      .then((response) => {
        if (!active) return;
        setInfo(response);
        setReachable(true);
      })
      .catch(() => {
        if (active) setReachable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const setField = <K extends keyof GuestRegistrationPayload>(key: K, value: GuestRegistrationPayload[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    if (!form.firstName.trim() || !form.lastName.trim() || !form.organization.trim() ||
        !form.visitReason.trim() || !form.hostUnit.trim() || !form.visitDate || !form.visitTime) {
      setError('همه اطلاعات ضروری را کامل کنید.');
      return;
    }
    if (!isValidIranianNationalId(form.nationalId)) {
      setError('کد ملی واردشده معتبر نیست.');
      return;
    }
    if (!isValidIranianMobile(form.mobile)) {
      setError('شماره تلفن همراه واردشده معتبر نیست.');
      return;
    }
    if (form.visitDate < tehranTodayKey()) {
      setError('تاریخ مراجعه نمی‌تواند در گذشته باشد.');
      return;
    }

    setSubmitting(true);
    try {
      await api.submitGuestRegistration({
        ...form,
        nationalId: normalizeIranianDigits(form.nationalId),
        mobile: normalizeIranianMobile(form.mobile),
        visitDate: normalizeIranianDigits(form.visitDate),
        visitTime: normalizeIranianDigits(form.visitTime),
        website,
      });
      setForm(INITIAL_FORM);
      setWebsite('');
      setSubmitted(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ثبت درخواست انجام نشد؛ دوباره تلاش کنید.');
    } finally {
      setSubmitting(false);
    }
  };

  const companyName = info?.companyName || DEFAULT_COMPANY;
  const systemName = info?.systemName || DEFAULT_SYSTEM;
  const logo = info ? info.logoDataUrl || info.logoLetter : 'چ';

  return (
    <div className="guest guest--registration">
      <section className="guest__card guest__card--registration">
        <div className="guest__head">
          <div className="guest__logo">
            {logo.startsWith('data:') ? <img src={logo} alt="" /> : logo}
          </div>
          <div className="grow">
            <div className="guest__company">{companyName}</div>
            <div className="guest__tag">{systemName}</div>
          </div>
        </div>

        <h1 className="guest__title">ثبت‌نام مهمانان</h1>
        <p className="guest__intro">
          اطلاعات زیر برای بررسی درخواست مراجعه دریافت می‌شود. ثبت درخواست حساب کاربری نمی‌سازد و دسترسی به پنل داخلی نمی‌دهد.
        </p>

        {reachable === false ? (
          <div className="notice notice--warn" role="alert">
            <Icon name="info" size={16} />
            <span>ارتباط با سرور برقرار نشد؛ چند لحظه بعد دوباره تلاش کنید.</span>
          </div>
        ) : null}

        {submitted ? (
          <div className="guest-registration__success" role="status" aria-live="polite">
            <div className="guest__success-icon"><Icon name="check" size={26} /></div>
            <div className="guest__success-text">درخواست شما ثبت شد و در انتظار بررسی است.</div>
            <Button type="button" variant="outline" onClick={() => setSubmitted(false)}>ثبت درخواست دیگر</Button>
          </div>
        ) : (
          <form className="guest__form guest-registration__form" onSubmit={submit} autoComplete="on">
            {error ? (
              <div className="notice notice--danger guest-registration__message" role="alert">
                <Icon name="warning" size={16} />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="guest-registration__honeypot" aria-hidden="true">
              <label htmlFor="guest-registration-website">وب‌سایت</label>
              <input
                id="guest-registration-website"
                name="website"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                tabIndex={-1}
                autoComplete="off"
              />
            </div>

            <div className="guest-registration__grid">
              <Field label="نام" required htmlFor="guest-registration-first-name">
                <Input id="guest-registration-first-name" value={form.firstName} onChange={(event) => setField('firstName', event.target.value)} maxLength={80} autoComplete="given-name" />
              </Field>
              <Field label="نام خانوادگی" required htmlFor="guest-registration-last-name">
                <Input id="guest-registration-last-name" value={form.lastName} onChange={(event) => setField('lastName', event.target.value)} maxLength={80} autoComplete="family-name" />
              </Field>
              <Field label="کد ملی" required htmlFor="guest-registration-national-id" hint="۱۰ رقم؛ اطلاعات فقط برای کاربران مجاز نمایش داده می‌شود.">
                <Input
                  id="guest-registration-national-id"
                  value={form.nationalId}
                  onChange={(event) => setField('nationalId', normalizeNationalIdInput(event.target.value))}
                  maxLength={10}
                  inputMode="numeric"
                  autoComplete="off"
                  dir="ltr"
                />
              </Field>
              <Field label="شماره تلفن همراه" required htmlFor="guest-registration-mobile">
                <Input
                  id="guest-registration-mobile"
                  type="tel"
                  value={form.mobile}
                  onChange={(event) => setField('mobile', event.target.value)}
                  maxLength={16}
                  inputMode="tel"
                  autoComplete="tel-national"
                  dir="ltr"
                />
              </Field>
              <Field label="نام شرکت یا سازمان" required htmlFor="guest-registration-organization">
                <Input id="guest-registration-organization" value={form.organization} onChange={(event) => setField('organization', event.target.value)} maxLength={160} autoComplete="organization" />
              </Field>
              <Field label="شخص یا واحد مورد ملاقات" required htmlFor="guest-registration-host">
                <Input id="guest-registration-host" value={form.hostUnit} onChange={(event) => setField('hostUnit', event.target.value)} maxLength={160} />
              </Field>
              <Field label="علت مراجعه" required htmlFor="guest-registration-reason" className="guest-registration__field--wide">
                <Textarea id="guest-registration-reason" value={form.visitReason} onChange={(event) => setField('visitReason', event.target.value)} maxLength={1000} rows={3} />
              </Field>
              <Field label="تاریخ مراجعه" required htmlFor="guest-registration-date">
                <Input id="guest-registration-date" type="date" min={tehranTodayKey()} value={form.visitDate} onChange={(event) => setField('visitDate', event.target.value)} />
              </Field>
              <Field label="ساعت مراجعه" required htmlFor="guest-registration-time">
                <Input id="guest-registration-time" type="time" value={form.visitTime} onChange={(event) => setField('visitTime', event.target.value)} />
              </Field>
              <Field label="توضیحات تکمیلی" htmlFor="guest-registration-notes" className="guest-registration__field--wide">
                <Textarea id="guest-registration-notes" value={form.notes} onChange={(event) => setField('notes', event.target.value)} maxLength={2000} rows={3} />
              </Field>
            </div>

            <Button type="submit" variant="primary" block icon="check" disabled={submitting || reachable === false}>
              {submitting ? 'در حال ثبت درخواست…' : 'ارسال درخواست برای بررسی'}
            </Button>
          </form>
        )}

        <div className="guest__foot">
          <Icon name="shield" size={14} />
          <span>این فرم مستقل از ورود کارکنان است و اطلاعات آن در پنل فقط برای کاربران دارای مجوز قابل مشاهده است.</span>
        </div>
        <Link className="guest-registration__back" to="/login">بازگشت به ورود کارکنان</Link>
      </section>
    </div>
  );
}
