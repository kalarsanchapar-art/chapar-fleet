import { useRef, useState } from 'react';
import type { AppSettings } from '../../types';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';
import { DEFAULT_SETTINGS, mix } from '../../lib/settings';

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

function safeHex(value: string, fallback: string): string {
  return HEX_PATTERN.test(value) ? value : fallback;
}

export function SettingsPage() {
  const { settings, updateSettings, notify, serverMode } = useApp();
  const [form, setForm] = useState<AppSettings>(settings);
  const logoRef = useRef<HTMLInputElement | null>(null);

  const update = (patch: Partial<AppSettings>) => setForm((prev) => ({ ...prev, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(settings);

  const handleLogoFile = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('فقط فایل تصویری (PNG، JPG یا SVG) مجاز است.', 'danger');
      return;
    }
    if (file.size > 600 * 1024) {
      notify('حجم فایل لوگو باید کمتر از ۶۰۰ کیلوبایت باشد.', 'danger');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => update({ logoDataUrl: String(reader.result ?? '') });
    reader.readAsDataURL(file);
  };

  const save = () => {
    const payload: AppSettings = {
      ...form,
      companyName: form.companyName.trim() || DEFAULT_SETTINGS.companyName,
      systemName: form.systemName.trim() || DEFAULT_SETTINGS.systemName,
      logoLetter: form.logoLetter.trim().slice(0, 2) || DEFAULT_SETTINGS.logoLetter,
      primaryColor: safeHex(form.primaryColor, DEFAULT_SETTINGS.primaryColor),
      accentColor: safeHex(form.accentColor, DEFAULT_SETTINGS.accentColor),
    };
    const result = updateSettings(payload);
    if (!result.ok) {
      notify(result.message ?? 'ذخیره تنظیمات انجام نشد.', 'danger');
      return;
    }
    setForm(payload);
    notify('تنظیمات سامانه ذخیره و اعمال شد.', 'ok');
  };

  const resetDefaults = () => {
    setForm({ ...DEFAULT_SETTINGS });
    notify('مقادیر پیش‌فرض بازیابی شد؛ برای اعمال، «ذخیره تنظیمات» را بزنید.', 'info');
  };

  const primary = safeHex(form.primaryColor, DEFAULT_SETTINGS.primaryColor);
  const accent = safeHex(form.accentColor, DEFAULT_SETTINGS.accentColor);

  return (
    <>
      <PageHeader
        title="تنظیمات و شخصی‌سازی سامانه"
        subtitle="نام سازمان، لوگو و رنگ‌بندی سامانه را متناسب با شرکت خود تنظیم کنید"
        actions={
          <>
            <Button size="sm" variant="ghost" icon="history" onClick={resetDefaults}>
              مقادیر پیش‌فرض
            </Button>
            <Button variant="primary" icon="check" onClick={save} disabled={!dirty}>
              ذخیره تنظیمات
            </Button>
          </>
        }
      />

      <div className="grid-dash">
        <div className="stack-16">
          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">هویت سازمانی</div>
                <div className="card__sub">این نام‌ها در منوی کنار، صفحه ورود و سرصفحه گزارش‌های چاپی نمایش داده می‌شوند</div>
              </div>
            </div>
            <div className="card__body">
              <div className="form-grid">
                <Field label="نام شرکت / سازمان" required hint="مثال: شرکت کالا رسان چاپار">
                  <Input
                    value={form.companyName}
                    onChange={(event) => update({ companyName: event.target.value })}
                    placeholder="نام شرکت"
                  />
                </Field>
                <Field label="نام سامانه" required hint="مثال: سامانه پایش ناوگان">
                  <Input
                    value={form.systemName}
                    onChange={(event) => update({ systemName: event.target.value })}
                    placeholder="نام سامانه"
                  />
                </Field>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">لوگوی سازمان</div>
                <div className="card__sub">تصویر مربعی PNG، JPG یا SVG با حجم حداکثر ۶۰۰ کیلوبایت</div>
              </div>
            </div>
            <div className="card__body">
              <div className="flex wrap gap-14">
                <div className="logo-preview">
                  {form.logoDataUrl ? <img src={form.logoDataUrl} alt="لوگوی سازمان" /> : form.logoLetter || 'چ'}
                </div>

                <div className="flex-col grow" style={{ gap: 10 }}>
                  <div className="btn-group">
                    <Button size="sm" icon="plus" onClick={() => logoRef.current?.click()}>
                      انتخاب فایل لوگو
                    </Button>
                    {form.logoDataUrl ? (
                      <Button size="sm" variant="ghost" icon="close" onClick={() => update({ logoDataUrl: '' })}>
                        حذف لوگو
                      </Button>
                    ) : null}
                  </div>
                  <div className="tiny muted">
                    اگر لوگویی بارگذاری نشود، نشان متنی زیر به‌جای آن نمایش داده می‌شود.
                  </div>
                  <Field label="نشان متنی (حداکثر ۲ نویسه)" className="w-full" htmlFor="logo-letter">
                    <Input
                      id="logo-letter"
                      value={form.logoLetter}
                      maxLength={2}
                      onChange={(event) => update({ logoLetter: event.target.value })}
                      placeholder="چ"
                      style={{ maxWidth: 140 }}
                    />
                  </Field>
                </div>
              </div>

              <input
                ref={logoRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                style={{ display: 'none' }}
                onChange={(event) => {
                  handleLogoFile(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">رنگ سازمانی</div>
                <div className="card__sub">
                  رنگ اصلی در منو، دکمه‌ها و سرصفحه‌ها استفاده می‌شود؛ رنگ تأکید برای برجسته‌سازی و پیوندها
                </div>
              </div>
            </div>
            <div className="card__body">
              <div className="form-grid">
                <Field label="رنگ اصلی (سرمه سازمانی)">
                  <div className="color-field">
                    <input
                      type="color"
                      className="color-input"
                      value={primary}
                      onChange={(event) => update({ primaryColor: event.target.value })}
                      aria-label="رنگ اصلی"
                    />
                    <Input
                      value={form.primaryColor}
                      onChange={(event) => update({ primaryColor: event.target.value })}
                      className="num"
                      dir="ltr"
                      placeholder="#0e2b4d"
                    />
                  </div>
                </Field>
                <Field label="رنگ تأکید">
                  <div className="color-field">
                    <input
                      type="color"
                      className="color-input"
                      value={accent}
                      onChange={(event) => update({ accentColor: event.target.value })}
                      aria-label="رنگ تأکید"
                    />
                    <Input
                      value={form.accentColor}
                      onChange={(event) => update({ accentColor: event.target.value })}
                      className="num"
                      dir="ltr"
                      placeholder="#3d84c6"
                    />
                  </div>
                </Field>
              </div>
            </div>
          </section>
        </div>

        <aside className="stack-16">
          <section className="card">
            <div className="card__head">
              <div className="card__title">پیش‌نمایش</div>
            </div>
            <div className="card__body">
              <div
                className="brand-preview"
                style={{
                  background: `linear-gradient(180deg, ${mix(primary, '#000000', 0.5)} 0%, ${mix(
                    primary,
                    '#000000',
                    0.72,
                  )} 100%)`,
                }}
              >
                <div className="brand-preview__logo">
                  {form.logoDataUrl ? <img src={form.logoDataUrl} alt="" /> : form.logoLetter || 'چ'}
                </div>
                <div>
                  <div className="brand-preview__name">{form.companyName || 'نام شرکت'}</div>
                  <div className="brand-preview__tag">{form.systemName || 'نام سامانه'}</div>
                </div>
              </div>

              <div className="btn-group mt-14">
                <span className="btn btn--sm" style={{ background: primary, color: '#fff' }}>
                  دکمه اصلی
                </span>
                <span
                  className="btn btn--sm"
                  style={{ background: mix(accent, '#ffffff', 0.9), color: primary }}
                >
                  دکمه ثانویه
                </span>
                <span className="btn btn--sm" style={{ border: `1px solid ${mix(accent, '#ffffff', 0.55)}` }}>
                  کادر
                </span>
              </div>

              <hr className="divider" />

              <div className="tiny muted" style={{ lineHeight: 1.9 }}>
                عنوان مرورگر: <span className="strong">{form.companyName}</span> | {form.systemName}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card__body">
              <div className="flex gap-6" style={{ alignItems: 'flex-start' }}>
                <Icon name="info" size={16} />
                <div className="small muted" style={{ lineHeight: 1.9 }}>
                  تنظیمات فقط توسط نقش «مدیر سامانه» قابل تغییر است و هر تغییر در گزارش فعالیت‌ها ثبت
                  می‌شود. منبع داده فعلی:{' '}
                  <span className="strong">
                    {serverMode ? 'سرور (دیتابیس MySQL)' : 'حافظه همین مرورگر'}
                  </span>
                  {serverMode
                    ? ' — تغییرات روی سرور ذخیره می‌شود و برای همه دستگاه‌ها یکسان است.'
                    : ' — برای اشتراک داده بین چند دستگاه، سرور و دیتابیس را فعال کنید.'}
                </div>
              </div>
              <Button variant="primary" icon="check" block className="mt-14" onClick={save} disabled={!dirty}>
                ذخیره تنظیمات
              </Button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
