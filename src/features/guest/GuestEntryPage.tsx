import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import type { GuestEntryInfo } from '../../types';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';

/* ─────────────────────────────────────────────────────────────
   صفحه عمومی «ثبت ورود مهمان»
   بدون ورود، بدون حساب کاربری و بدون هیچ داده داخلی؛ مهمان فقط
   نام و پلاک را وارد می‌کند و زمان ورود را سرور ثبت می‌کند.
   ───────────────────────────────────────────────────────────── */

const SUCCESS_MESSAGE = 'ثبت اطلاعات با موفقیت انجام شد.';
const RESET_AFTER_MS = 8000;
const DEFAULT_COMPANY = 'شرکت کالا رسان چاپار';
const DEFAULT_SYSTEM = 'سامانه پایش ناوگان';

export function GuestEntryPage() {
  const [info, setInfo] = useState<GuestEntryInfo | null>(null);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [fullName, setFullName] = useState('');
  const [plate, setPlate] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .guestInfo()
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

  /* پس از پیام موفقیت، فرم برای مهمان بعدی خالی و آماده می‌شود. */
  useEffect(() => {
    if (!done) return undefined;
    const timer = window.setTimeout(() => setDone(false), RESET_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [done]);

  const companyName = info?.companyName || DEFAULT_COMPANY;
  const systemName = info?.systemName || DEFAULT_SYSTEM;
  const logo = info ? info.logoDataUrl || info.logoLetter : 'چ';

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    const name = fullName.trim();
    const plateText = plate.trim();
    if (name.length < 3) {
      setError('نام و نام خانوادگی را کامل وارد کنید.');
      return;
    }
    if (plateText.length < 4) {
      setError('شماره پلاک خودرو را کامل وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      await api.submitGuestEntry({ fullName: name, plate: plateText });
      setFullName('');
      setPlate('');
      setDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ثبت اطلاعات انجام نشد؛ دوباره تلاش کنید.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="guest">
        <section className="guest__card guest__card--done">
          <div className="guest__success" role="status" aria-live="polite">
            <div className="guest__success-icon">
              <Icon name="check" size={26} />
            </div>
            <div className="guest__success-text">{SUCCESS_MESSAGE}</div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="guest">
      <section className="guest__card">
        <div className="guest__head">
          <div className="guest__logo">{logo.startsWith('data:') ? <img src={logo} alt="" /> : logo}</div>
          <div className="grow">
            <div className="guest__company">{companyName}</div>
            <div className="guest__tag">{systemName}</div>
          </div>
        </div>

        <h1 className="guest__title">ثبت ورود مهمان</h1>
        <p className="guest__intro">
          اگر با خودروی شخصی یا خودروی دیگر برای انجام کار وارد محوطه می‌شوید، نام و شماره پلاک خودرو را ثبت کنید.
        </p>

        <form className="guest__form" onSubmit={submit} autoComplete="off">
            {reachable === false ? (
              <div className="notice notice--warn" role="alert">
                <Icon name="info" size={16} />
                <span>ارتباط با سرور سامانه برقرار نشد؛ لطفاً به مسئول گیت اطلاع دهید.</span>
              </div>
            ) : null}

            {error ? (
              <div className="notice notice--danger" role="alert">
                <Icon name="warning" size={16} />
                <span>{error}</span>
              </div>
            ) : null}

            <Field label="نام و نام خانوادگی" required htmlFor="guest-full-name">
              <Input
                id="guest-full-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                maxLength={160}
                placeholder="مثال: علی رضایی"
                autoFocus
              />
            </Field>

            <Field
              label="شماره پلاک خودرو"
              required
              htmlFor="guest-plate"
              hint="مثال: ۱۲ ب ۳۴۵ — ایران ۱۱"
            >
              <Input
                id="guest-plate"
                value={plate}
                onChange={(event) => setPlate(event.target.value)}
                maxLength={32}
                placeholder="۱۲ ب ۳۴۵ — ایران ۱۱"
                spellCheck={false}
              />
            </Field>

            <Button
              type="submit"
              variant="primary"
              block
              icon="check"
              disabled={submitting || reachable === false}
            >
              {submitting ? 'در حال ثبت…' : 'ثبت اطلاعات'}
            </Button>

            <div className="guest__note">
              <Icon name="clock" size={15} />
              <span>تاریخ و ساعت ورود به‌صورت خودکار توسط سامانه و به وقت تهران ثبت می‌شود.</span>
            </div>
          </form>

        <div className="guest__foot">
          <Icon name="shield" size={14} />
          <span>این صفحه فقط برای ثبت ورود مهمان است؛ هیچ بخش داخلی سامانه برای شما قابل دسترسی نیست.</span>
        </div>
      </section>
    </div>
  );
}
