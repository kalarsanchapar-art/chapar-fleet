import { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../../types';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';
import {
  DEFAULT_SETTINGS,
  DENSITIES,
  THEME_MODES,
  THEME_PRESETS,
  applySeo,
  applyTheme,
  mix,
  resolveSettings,
} from '../../lib/settings';

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

function safeHex(value: string, fallback: string): string {
  return HEX_PATTERN.test(value) ? value : fallback;
}

function isHttpUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function escapeXml(value: string): string {
  const entities: Record<string, string> = {
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  };
  return value.replace(/[<>&'\"]/g, (char) => entities[char] ?? char);
}

export function SettingsPage() {
  const { settings, updateSettings, notify, serverMode } = useApp();
  const [form, setForm] = useState<AppSettings>(settings);
  const [logoShape, setLogoShape] = useState<'rounded' | 'circle'>('rounded');
  const [logoTextColor, setLogoTextColor] = useState('#ffffff');
  const logoRef = useRef<HTMLInputElement | null>(null);
  const savedSettings = useRef<AppSettings>(settings);

  savedSettings.current = settings;

  const update = (patch: Partial<AppSettings>) => setForm((prev) => ({ ...prev, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(settings);

  /* پیش‌نمایش زنده: پوسته و اطلاعات مرورگر هم‌زمان با تنظیمات به‌روز می‌شوند */
  useEffect(() => {
    applyTheme(resolveSettings(form));
    applySeo(form);
  }, [form]);

  /* تا ذخیره نشده، با خروج از صفحه تنظیمات تنظیمات ذخیره‌شده برمی‌گردد */
  useEffect(
    () => () => {
      applyTheme(savedSettings.current);
      applySeo(savedSettings.current);
    },
    [],
  );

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

  const createLogo = () => {
    const mark = (form.logoLetter.trim() || form.companyName.trim().slice(0, 2) || 'چ').slice(0, 2);
    const background = safeHex(form.primaryColor, DEFAULT_SETTINGS.primaryColor);
    const accentColor = safeHex(form.accentColor, DEFAULT_SETTINGS.accentColor);
    const foreground = safeHex(logoTextColor, '#ffffff');
    const shape = logoShape === 'circle'
      ? `<circle cx="256" cy="256" r="244" fill="${background}"/>`
      : `<rect x="12" y="12" width="488" height="488" rx="112" fill="${background}"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${shape}<circle cx="405" cy="108" r="29" fill="${accentColor}"/><text x="256" y="278" text-anchor="middle" dominant-baseline="middle" fill="${foreground}" font-family="Vazirmatn, sans-serif" font-size="190" font-weight="800" direction="rtl">${escapeXml(mark)}</text></svg>`;
    update({ logoDataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
    notify('لوگوی متنی ساخته شد؛ برای استفاده در سامانه، تنظیمات را ذخیره کنید.', 'ok');
  };

  const save = () => {
    if (!isHttpUrl(form.canonicalUrl) || !isHttpUrl(form.seoImageUrl)) {
      notify('نشانی canonical و تصویر اشتراک‌گذاری باید با http:// یا https:// شروع شود.', 'danger');
      return;
    }
    const payload: AppSettings = {
      ...form,
      companyName: form.companyName.trim() || DEFAULT_SETTINGS.companyName,
      systemName: form.systemName.trim() || DEFAULT_SETTINGS.systemName,
      logoLetter: form.logoLetter.trim().slice(0, 2) || DEFAULT_SETTINGS.logoLetter,
      primaryColor: safeHex(form.primaryColor, DEFAULT_SETTINGS.primaryColor),
      accentColor: safeHex(form.accentColor, DEFAULT_SETTINGS.accentColor),
      themeMode: form.themeMode === 'dark' || form.themeMode === 'auto' ? form.themeMode : 'light',
      density: form.density === 'compact' ? 'compact' : 'comfortable',
      seoTitle: form.seoTitle.trim().slice(0, 180),
      seoDescription: form.seoDescription.trim().slice(0, 320),
      seoKeywords: form.seoKeywords.trim().slice(0, 500),
      canonicalUrl: form.canonicalUrl.trim().slice(0, 512),
      seoImageUrl: form.seoImageUrl.trim().slice(0, 1000),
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

  const applyPreset = (primaryColor: string, accentColor: string) => {
    update({ primaryColor, accentColor });
  };

  const primary = safeHex(form.primaryColor, DEFAULT_SETTINGS.primaryColor);
  const accent = safeHex(form.accentColor, DEFAULT_SETTINGS.accentColor);

  return (
    <>
      <PageHeader
        title="تنظیمات و شخصی‌سازی سامانه"
        subtitle="هویت سازمانی، لوگو، تم روشن/تاریک و چیدمان را متناسب با شرکت خود تنظیم کنید"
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
                    maxLength={160}
                  />
                </Field>
                <Field label="نام سامانه" required hint="مثال: سامانه پایش ناوگان">
                  <Input
                    value={form.systemName}
                    onChange={(event) => update({ systemName: event.target.value })}
                    placeholder="نام سامانه"
                    maxLength={160}
                  />
                </Field>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">نمایش، تم و چیدمان</div>
                <div className="card__sub">
                  حالت تاریک برای شب و نمایشگر کم‌نور؛ چیدمان فشرده برای دسکتاپ و چیدمان راحت برای موبایل
                </div>
              </div>
            </div>
            <div className="card__body">
              <div className="theme-options" role="radiogroup" aria-label="حالت نمایش">
                {THEME_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    role="radio"
                    aria-checked={form.themeMode === mode.id}
                    className={['theme-option', form.themeMode === mode.id ? 'theme-option--active' : '']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => update({ themeMode: mode.id })}
                  >
                    <span
                      className={`theme-option__preview theme-option__preview--${mode.id}`}
                      aria-hidden="true"
                    >
                      <span />
                      <span />
                    </span>
                    <span className="flex gap-6">
                      <Icon
                        name={mode.id === 'light' ? 'sun' : mode.id === 'dark' ? 'moon' : 'monitor'}
                        size={15}
                      />
                      {mode.label}
                    </span>
                  </button>
                ))}
              </div>

              <hr className="divider" />

              <Field label="تراکم چیدمان">
                <div className="segmented segmented--block" role="radiogroup" aria-label="تراکم چیدمان">
                  {DENSITIES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={form.density === item.id}
                      className={[
                        'segmented__opt',
                        form.density === item.id ? 'segmented__opt--active' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => update({ density: item.id })}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <span className="tiny muted mt-8">
                  {DENSITIES.find((item) => item.id === form.density)?.hint}
                </span>
              </Field>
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
              <div className="preset-grid">
                {THEME_PRESETS.map((preset) => {
                  const active =
                    primary.toLowerCase() === preset.primaryColor.toLowerCase() &&
                    accent.toLowerCase() === preset.accentColor.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={['preset', active ? 'preset--active' : ''].filter(Boolean).join(' ')}
                      onClick={() => applyPreset(preset.primaryColor, preset.accentColor)}
                    >
                      <span className="preset__dots" aria-hidden="true">
                        <span style={{ background: preset.primaryColor }} />
                        <span style={{ background: preset.accentColor }} />
                      </span>
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <hr className="divider" />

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
                      maxLength={7}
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
                      maxLength={7}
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

              <div className="preview-sample">
                <div className="stat__label">نمونه کارت آماری</div>
                <div className="stat__value" style={{ color: primary }}>
                  ۲۴
                </div>
                <div className="stat__hint">این کارت با رنگ سازمانی شما هماهنگ می‌شود</div>
              </div>

              <hr className="divider" />

              <div className="tiny muted" style={{ lineHeight: 1.9 }}>
                عنوان مرورگر: <span className="strong">{form.seoTitle.trim() || `${form.companyName} | ${form.systemName}`}</span>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">سازنده لوگوی اختصاصی</div>
                <div className="card__sub">از نشان متنی و رنگ‌های سازمانی یک لوگوی برداری بسازید؛ لوگو به‌عنوان نماد مرورگر هم استفاده می‌شود.</div>
              </div>
            </div>
            <div className="card__body">
              <div className="form-grid">
                <Field label="شکل لوگو">
                  <div className="segmented segmented--block" role="radiogroup" aria-label="شکل لوگو">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={logoShape === 'rounded'}
                      className={['segmented__opt', logoShape === 'rounded' ? 'segmented__opt--active' : ''].filter(Boolean).join(' ')}
                      onClick={() => setLogoShape('rounded')}
                    >
                      مربع گرد
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={logoShape === 'circle'}
                      className={['segmented__opt', logoShape === 'circle' ? 'segmented__opt--active' : ''].filter(Boolean).join(' ')}
                      onClick={() => setLogoShape('circle')}
                    >
                      دایره‌ای
                    </button>
                  </div>
                </Field>
                <Field label="رنگ نوشته لوگو">
                  <input
                    type="color"
                    className="color-input"
                    value={logoTextColor}
                    onChange={(event) => setLogoTextColor(event.target.value)}
                    aria-label="رنگ نوشته لوگو"
                  />
                </Field>
              </div>
              <div className="tiny muted mt-8 mb-12">
                نشان از حروف واردشده در بخش لوگو ساخته می‌شود؛ رنگ زمینه از رنگ اصلی و نقطه تأکید از رنگ سازمانی گرفته می‌شود.
              </div>
              <Button variant="primary" icon="check" block onClick={createLogo}>
                ساخت لوگو از نشان متنی
              </Button>
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">تنظیمات سئو و اشتراک‌گذاری</div>
                <div className="card__sub">عنوان و توضیحات مرورگر، آدرس canonical و پیش‌نمایش شبکه‌های اجتماعی را تنظیم کنید.</div>
              </div>
            </div>
            <div className="card__body">
              <div className="stack-16">
                <Field label="عنوان سئو" hint="تا ۱۸۰ نویسه؛ در صورت خالی‌بودن از نام شرکت و سامانه استفاده می‌شود.">
                  <Input
                    value={form.seoTitle}
                    onChange={(event) => update({ seoTitle: event.target.value })}
                    placeholder={`${form.companyName} | ${form.systemName}`}
                    maxLength={180}
                  />
                </Field>
                <Field label="توضیحات متا" hint="خلاصه‌ای کوتاه برای نتیجه جست‌وجو و اشتراک‌گذاری؛ حداکثر ۳۲۰ نویسه.">
                  <textarea
                    className="textarea"
                    rows={4}
                    value={form.seoDescription}
                    onChange={(event) => update({ seoDescription: event.target.value })}
                    maxLength={320}
                    placeholder="توضیح کوتاه درباره سامانه و خدمات سازمان"
                  />
                </Field>
                <Field label="کلیدواژه‌ها" hint="با ویرگول جدا کنید؛ مانند مدیریت ناوگان، بازرسی خودرو.">
                  <Input
                    value={form.seoKeywords}
                    onChange={(event) => update({ seoKeywords: event.target.value })}
                    maxLength={500}
                    placeholder="مدیریت ناوگان، بازرسی خودرو"
                  />
                </Field>
                <Field label="آدرس اصلی سایت (Canonical)" hint="آدرس کامل سایت؛ از http:// یا https:// استفاده کنید.">
                  <Input
                    type="url"
                    value={form.canonicalUrl}
                    onChange={(event) => update({ canonicalUrl: event.target.value })}
                    maxLength={512}
                    dir="ltr"
                    placeholder="https://chaparcheck.me/"
                  />
                </Field>
                <Field label="تصویر پیش‌نمایش اشتراک‌گذاری" hint="اختیاری؛ باید یک نشانی عمومی و کامل تصویر باشد.">
                  <Input
                    type="url"
                    value={form.seoImageUrl}
                    onChange={(event) => update({ seoImageUrl: event.target.value })}
                    maxLength={1000}
                    dir="ltr"
                    placeholder="https://example.com/social-preview.jpg"
                  />
                </Field>
              </div>
              <div className="preview-sample mt-14">
                <div className="strong">{form.seoTitle.trim() || `${form.companyName} | ${form.systemName}`}</div>
                <div className="tiny muted mt-4">{form.seoDescription.trim() || `${form.systemName} - ${form.companyName}`}</div>
                <div className="num tiny text-navy mt-4">{form.canonicalUrl || 'نشانی اصلی تنظیم نشده است'}</div>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">امنیت و نشست کاربران</div>
                <div className="card__sub">قواعد امنیتی برای همه نقش‌ها اعمال می‌شود</div>
              </div>
            </div>
            <div className="card__body">
              <div className="security-list">
                <div className="security-row">
                  <Icon name="shield" size={15} />
                  <span>نشست پس از ۳۰ دقیقه بی‌فعالیتی خودکار بسته می‌شود.</span>
                </div>
                <div className="security-row">
                  <Icon name="warning" size={15} />
                  <span>پس از ۵ تلاش ناموفق، ورود همان ایمیل/نام کاربری ۱۵ دقیقه قفل می‌شود.</span>
                </div>
                <div className="security-row">
                  <Icon name="check" size={15} />
                  <span>گذرواژه‌ها با scrypt هش می‌شوند و هیچ‌جا به‌صورت متن ذخیره نمی‌شوند.</span>
                </div>
                <div className="security-row">
                  <Icon name="mail" size={15} />
                  <span>توکن‌های اوت‌لوک رمزنگاری‌شده‌اند و گذرواژه ایمیل ذخیره نمی‌شود.</span>
                </div>
              </div>

              <hr className="divider" />

              <div className="small muted" style={{ lineHeight: 1.9 }}>
                منبع داده فعلی:{' '}
                <span className="strong">
                  {serverMode ? 'سرور (دیتابیس MySQL)' : 'حافظه همین مرورگر'}
                </span>
                {serverMode
                  ? ' — تغییرات روی سرور ذخیره می‌شود و برای همه دستگاه‌ها یکسان است.'
                  : ' — برای اشتراک داده بین چند دستگاه، سرور و دیتابیس را فعال کنید.'}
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
