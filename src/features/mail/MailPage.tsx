import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { MailMessage, MailMessageDetail, MailStatus } from '../../types';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { EmptyState } from '../../components/ui/EmptyState';
import * as apiClient from '../../lib/api';
import { formatDateTime } from '../../lib/dates';
import { htmlToText, safeErrorMessage } from '../../lib/security';
import { toFaDigits } from '../../lib/digits';

/* ─────────────────────────────────────────────────────────────
   صندوق ایمیل سازمانی (اوت‌لوک)
   اتصال با OAuth مایکروسافت انجام می‌شود؛ گذرواژه ایمیل هرگز در
   سایت گرفته نمی‌شود. هر کاربر صندوق ایمیل خودش را می‌بیند.
   ───────────────────────────────────────────────────────────── */

const PAGE_SIZE = 20;

/** ترجمه خطاهای رایج مایکروسافت به راهنمای فارسی */
const HINTS: Record<string, string> = {
  AADSTS50011:
    'آدرس Redirect URI در پرتال Azure با آدرس این سرور یکی نیست؛ دقیقاً همان آدرسی که پایین نوشته شده را در بخش Authentication ← Redirect URI (Web) بگذارید.',
  AADSTS700016:
    'Client ID در فایل .env با اپلیکیشن Azure نمی‌خواند؛ مقدار Application (client) ID را از پرتال کپی کنید.',
  AADSTS7000215:
    'Client secret نادرست است؛ در Azure ← Certificates & secrets یک secret جدید بسازید و در .env بگذارید.',
  AADSTS7000222: 'Client secret منقضی شده است؛ در Azure یک secret جدید بسازید.',
  AADSTS65001:
    'اپلیکیشن اجازه Mail.Read ندارد؛ در API permissions روی Grant admin consent بزنید.',
  AADSTS50194:
    'اپلیکیشن تک‌مستأجری است ولی MICROSOFT_TENANT_ID روی common است؛ شناسه مستأجر را بگذارید.',
  AADSTS9002325:
    'نوع Redirect URI باید Web باشد (نه SPA یا Public client)؛ در Azure اصلاح کنید.',
  AADSTS50020:
    'این حساب مایکروسافتی برای این اپلیکیشن مجاز نیست؛ نوع Supported account types را بررسی کنید.',
  access_denied: 'اجازه دسترسی داده نشد؛ در صفحه مایکروسافت باید روی «Accept/قبول» بزنید.',
  invalid_client: 'Client ID یا Client secret نادرست است؛ مقادیر .env را بررسی کنید.',
};

const SETUP_STEPS: { title: string; text: string }[] = [
  {
    title: 'ساخت اپلیکیشن در Azure',
    text: 'به portal.azure.com بروید ← Microsoft Entra ID ← App registrations ← New registration. در Supported account types گزینه «Accounts in any organizational directory and personal Microsoft accounts» را بزنید (برای حساب کاری شرکت، تک‌مستأجری هم کافی است).',
  },
  {
    title: 'ثبت آدرس بازگشت (Redirect URI)',
    text: 'در بخش Authentication، پلتفرم Web را انتخاب کنید و آدرسی که پایین نوشته شده را دقیقاً همان‌جا بگذارید. یک حرف کم یا زیاد باعث خطای AADSTS50011 می‌شود.',
  },
  {
    title: 'دسترسی خواندن ایمیل',
    text: 'در API permissions ← Add a permission ← Microsoft Graph ← Delegated permissions، هر دو دسترسی Mail.Read و User.Read را اضافه کنید و بعد Grant admin consent بزنید.',
  },
  {
    title: 'ساخت Client secret',
    text: 'در Certificates & secrets ← New client secret یک secret بسازید و «Value» را (نه Secret ID را) کپی کنید؛ این مقدار فقط یک‌بار نشان داده می‌شود.',
  },
  {
    title: 'گذاشتن مقادیر در .env و اجرای دوباره سرور',
    text: 'MICROSOFT_CLIENT_ID، MICROSOFT_CLIENT_SECRET، MICROSOFT_REDIRECT_URI و MICROSOFT_TENANT_ID را در فایل .env بگذارید و سرور را با «npm run server» دوباره اجرا کنید. بعد این صفحه را به‌روزرسانی کنید.',
  },
];

export function MailPage() {
  const { serverMode, notify, refreshMail } = useApp();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<MailStatus | null>(null);
  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [selected, setSelected] = useState<MailMessageDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const connected = Boolean(status?.connected);
  const configured = Boolean(status?.configured);

  const load = useCallback(async () => {
    if (!serverMode) {
      setStatus(null);
      return;
    }

    setBusy(true);
    setError('');

    try {
      const next = await apiClient.api.mailStatus();
      setStatus(next);

      if (next.connected) {
        const inbox = await apiClient.api.mailInbox(PAGE_SIZE);
        setMessages(inbox.messages);
        setStatus({
          ...next,
          accountEmail: inbox.accountEmail || next.accountEmail,
          unreadCount: inbox.unreadCount,
          message: inbox.message ?? next.message,
        });
      } else {
        setMessages([]);
      }

      void refreshMail();
    } catch (issue) {
      setError(safeErrorMessage(issue, 'دریافت وضعیت صندوق ایمیل انجام نشد.'));
    } finally {
      setBusy(false);
    }
  }, [serverMode, refreshMail]);

  useEffect(() => {
    void load();
  }, [load]);

  /* پیام بازگشت از صفحه ورود مایکروسافت */
  useEffect(() => {
    const result = params.get('mail');
    if (!result) return;

    const code = params.get('code') || '';
    const hint = HINTS[code] || '';

    if (result === 'connected') {
      notify('صندوق ایمیل سازمانی به اوت‌لوک متصل شد.', 'ok');
    } else if (result === 'denied') {
      notify(hint || 'اجازه دسترسی داده نشد؛ دوباره تلاش کنید و روی «قبول» بزنید.', 'warn');
    } else {
      notify(hint || 'اتصال ایمیل انجام نشد؛ راهنمای پایین صفحه را بررسی کنید.', 'danger');
    }

    const next = new URLSearchParams(params);
    next.delete('mail');
    next.delete('code');
    setSearchParams(next, { replace: true });

    void load();
  }, [params, setSearchParams, notify, load]);

  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const { url } = await apiClient.api.mailAuthUrl(window.location.origin);
      /* مرورگر به صفحه ورود مایکروسافت می‌رود و بعد به همین صفحه برمی‌گردد */
      window.location.href = url;
    } catch (issue) {
      setError(safeErrorMessage(issue, 'اتصال به اوت‌لوک ممکن نشد.'));
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError('');
    try {
      await apiClient.api.mailDisconnect();
      setSelected(null);
      setMessages([]);
      notify('اتصال صندوق ایمیل قطع شد.', 'info');
      await load();
    } catch (issue) {
      setError(safeErrorMessage(issue, 'قطع اتصال ایمیل انجام نشد.'));
      setBusy(false);
    }
  };

  const openMessage = async (message: MailMessage) => {
    setBusy(true);
    setError('');
    try {
      const detail = await apiClient.api.mailMessage(message.id);
      setSelected(detail);

      if (!message.isRead) {
        try {
          await apiClient.api.mailMarkRead(message.id);
        } catch {
          /* خواندن پیام مهم‌تر از ثبت «خوانده‌شده» است */
        }
        setMessages((prev) =>
          prev.map((item) => (item.id === message.id ? { ...item, isRead: true } : item)),
        );
        void refreshMail();
      }
    } catch (issue) {
      setError(safeErrorMessage(issue, 'دریافت متن پیام انجام نشد.'));
    } finally {
      setBusy(false);
    }
  };

  const copyRedirect = async () => {
    const value = status?.redirectUri || '';
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      notify('آدرس Redirect URI کپی شد.', 'ok');
    } catch {
      notify('کپی نشد؛ آدرس را دستی انتخاب و کپی کنید.', 'warn');
    }
  };

  const unread = messages.filter((item) => !item.isRead).length;

  const setupCard = (
    <section className="card">
      <div className="card__head">
        <div>
          <div className="card__title">راه‌اندازی اتصال اوت‌لوک (یک‌بار)</div>
          <div className="card__sub">
            مایکروسافت اجازه خواندن ایمیل را فقط به اپلیکیشن ثبت‌شده در Azure می‌دهد؛ این کار یک‌بار
            و توسط مدیر انجام می‌شود.
          </div>
        </div>
        <Badge tone="warn">تنظیم نشده</Badge>
      </div>
      <div className="card__body">
        {status?.missing && status.missing.length > 0 ? (
          <div className="notice notice--warn" style={{ marginBottom: 16 }}>
            <Icon name="warning" size={16} />
            <div>
              <div className="notice__title">این مقادیر در فایل .env خالی هستند</div>
              <div className="flex wrap gap-6 mt-8">
                {status.missing.map((name) => (
                  <span className="badge badge--neutral num" key={name}>
                    {name}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        <div className="setup-steps">
          {SETUP_STEPS.map((step, index) => (
            <div className="setup-step" key={step.title}>
              <span className="setup-step__num">{toFaDigits(index + 1)}</span>
              <div>
                <div className="setup-step__title">{step.title}</div>
                <div className="setup-step__text">{step.text}</div>
              </div>
            </div>
          ))}
        </div>

        {status?.redirectUri ? (
          <div className="setup-redirect">
            <div className="tiny muted">این آدرس را دقیقاً در Azure ← Authentication ← Web بگذارید:</div>
            <div className="setup-redirect__box">
              <code className="num">{status.redirectUri}</code>
              <Button size="sm" variant="outline" icon="file" onClick={copyRedirect}>
                کپی
              </Button>
            </div>
            <div className="tiny muted mt-8">
              اگر آدرس اشتباه باشد، مایکروسافت خطای <span className="num">AADSTS50011</span> می‌دهد.
            </div>
          </div>
        ) : null}

        <div className="notice mt-14">
          <Icon name="info" size={16} />
          <div>
            پس از ذخیره .env، سرور را یک‌بار ببندید و با <span className="num">npm run server</span>{' '}
            دوباره اجرا کنید، بعد این صفحه را به‌روزرسانی کنید. مقادیر .env فقط هنگام روشن‌شدن سرور
            خوانده می‌شوند.
          </div>
        </div>

        <div className="btn-group mt-14">
          <Button size="sm" variant="primary" icon="refresh" onClick={load} disabled={busy}>
            بررسی دوباره تنظیمات
          </Button>
        </div>
      </div>
    </section>
  );

  return (
    <>
      <PageHeader
        title="ایمیل سازمانی"
        subtitle="صندوق ورودی حساب اوت‌لوک شما، داخل سامانه چاپار"
        actions={
          <>
            {serverMode ? (
              <Button size="sm" variant="outline" icon="refresh" onClick={load} disabled={busy}>
                به‌روزرسانی
              </Button>
            ) : null}
            {configured && connected ? (
              <Button size="sm" variant="ghost" icon="close" onClick={disconnect} disabled={busy}>
                قطع اتصال
              </Button>
            ) : null}
            {configured && !connected ? (
              <Button size="sm" variant="primary" icon="mail" onClick={connect} disabled={busy}>
                اتصال به اوت‌لوک
              </Button>
            ) : null}
          </>
        }
      />

      {error ? (
        <div className="notice notice--danger" style={{ marginBottom: 16 }} role="alert">
          <Icon name="warning" size={16} />
          <span>{error}</span>
        </div>
      ) : null}

      {!serverMode ? (
        <section className="card">
          <div className="card__body">
            <div className="mail-intro">
              <div className="empty__icon">
                <Icon name="mail" size={24} />
              </div>
              <div>
                <div className="card__title">صندوق ایمیل به سرور نیاز دارد</div>
                <div className="small muted" style={{ lineHeight: 1.9 }}>
                  اتصال اوت‌لوک در سرور انجام می‌شود: مرورگر به صفحه ورود مایکروسافت می‌رود، شما
                  اجازه خواندن ایمیل را می‌دهید و سامانه فقط پیام‌های صندوق ورودی را نشان می‌دهد. برای
                  فعال‌کردن، سرور و دیتابیس را بالا بیاورید (<span className="num">npm run server</span>)
                  و صفحه را دوباره باز کنید.
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : status && !configured ? (
        setupCard
      ) : !connected ? (
        <section className="card">
          <div className="card__body">
            <div className="mail-connect">
              <div className="mail-connect__mark">
                <Icon name="mail" size={26} />
              </div>
              <div className="card__title">حساب اوت‌لوک خود را وصل کنید</div>
              <div className="small muted" style={{ lineHeight: 1.9, maxWidth: 560 }}>
                روی «اتصال به اوت‌لوک» بزنید؛ صفحه ورود مایکروسافت باز می‌شود. با ایمیل و گذرواژه
                سازمانی وارد شوید و روی «Accept/قبول» بزنید. گذرواژه شما در سامانه چاپار ذخیره
                نمی‌شود؛ فقط توکن دسترسی (رمزنگاری‌شده) نگه‌داری می‌شود.
              </div>
              <div className="btn-group mt-14">
                <Button variant="primary" icon="mail" onClick={connect} disabled={busy}>
                  {busy ? 'در حال اتصال…' : 'اتصال به اوت‌لوک'}
                </Button>
                <Button variant="ghost" icon="refresh" onClick={load} disabled={busy}>
                  بررسی وضعیت
                </Button>
              </div>
              <div className="tiny muted mt-14">
                اگر مایکروسافت خطا داد، متن خطا و کد <span className="num">AADSTS…</span> را بفرستید
                تا همان لحظه راهنمایی کنم.
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>
          {status?.message ? (
            <div className="notice notice--warn" style={{ marginBottom: 16 }}>
              <Icon name="warning" size={16} />
              <span>{status.message}</span>
            </div>
          ) : null}

          <div className={['mail', selected ? 'mail--detail' : ''].filter(Boolean).join(' ')}>
            <section className="card mail-list">
              <div className="card__head">
                <div>
                  <div className="card__title">صندوق ورودی</div>
                  <div className="card__sub num">{status?.accountEmail}</div>
                </div>
                {status && status.unreadCount > 0 ? (
                  <Badge tone="info">{toFaDigits(status.unreadCount)} خوانده‌نشده</Badge>
                ) : null}
              </div>
              <div className="card__body card__body--tight">
                {busy && messages.length === 0 ? (
                  <div className="loading-block">در حال دریافت پیام‌ها…</div>
                ) : messages.length === 0 ? (
                  <EmptyState
                    icon="mail"
                    title="پیامی در صندوق ورودی نیست"
                    text="برای دریافت تازه‌ترین پیام‌ها «به‌روزرسانی» را بزنید."
                  />
                ) : (
                  messages.map((message) => (
                    <button
                      key={message.id}
                      type="button"
                      className={[
                        'mail-item',
                        !message.isRead ? 'mail-item--unread' : '',
                        selected?.id === message.id ? 'mail-item--active' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => openMessage(message)}
                    >
                      <span className="mail-item__top">
                        <span className="mail-item__from">
                          {!message.isRead ? <span className="mail-item__dot" aria-label="خوانده‌نشده" /> : null}
                          {message.fromName || message.fromAddress || 'فرستنده ناشناس'}
                        </span>
                        <span className="mail-item__time num">
                          {message.receivedAt ? formatDateTime(message.receivedAt) : ''}
                        </span>
                      </span>
                      <span className="mail-item__subject">{message.subject}</span>
                      <span className="mail-item__preview">{message.preview}</span>
                    </button>
                  ))
                )}
              </div>
              <div className="card__foot">
                <span>{toFaDigits(messages.length)} پیام آخر</span>
                <span className="tiny muted">
                  {unread > 0 ? `${toFaDigits(unread)} پیام خوانده‌نشده` : 'همه پیام‌ها خوانده شده‌اند'}
                </span>
              </div>
            </section>

            {selected ? (
              <section className="card mail-reader">
                <div className="card__head">
                  <div className="grow">
                    <div className="card__title">{selected.subject}</div>
                    <div className="card__sub">
                      {selected.fromName || 'فرستنده'}
                      {selected.fromAddress ? ` — ${selected.fromAddress}` : ''}
                    </div>
                  </div>
                  <div className="btn-group">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="chevron-right"
                      className="mail-reader__back"
                      onClick={() => setSelected(null)}
                    >
                      بازگشت
                    </Button>
                    {selected.webLink ? (
                      <a
                        className="btn btn--sm btn--outline"
                        href={selected.webLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Icon name="mail" size={14} />
                        مشاهده در اوت‌لوک
                      </a>
                    ) : null}
                  </div>
                </div>
                <div className="card__body">
                  <div className="mail-reader__meta small muted num">
                    {selected.receivedAt ? formatDateTime(selected.receivedAt) : ''}
                    {selected.toRecipients.length > 0
                      ? ` — به: ${selected.toRecipients.join('، ')}`
                      : ''}
                  </div>
                  <div className="mail-reader__body">
                    {htmlToText(selected.bodyText) || selected.preview || 'متنی برای نمایش نیست.'}
                  </div>
                  <div className="tiny muted mt-14">
                    پیام‌ها فقط خواندنی هستند و متن آن‌ها بدون اجرای HTML نمایش داده می‌شود؛ ارسال ایمیل
                    از داخل سامانه انجام نمی‌شود.
                  </div>
                </div>
              </section>
            ) : (
              <section className="card mail-reader mail-reader--empty">
                <div className="empty">
                  <div className="empty__icon">
                    <Icon name="mail" size={24} />
                  </div>
                  <div className="empty__title">یک پیام را انتخاب کنید</div>
                  <div className="empty__text">
                    فهرست صندوق ورودی در کنار نمایش داده می‌شود؛ در موبایل با لمس پیام، متن آن باز
                    می‌شود.
                  </div>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}
