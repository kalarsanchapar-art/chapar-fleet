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
   اتصال با حساب مایکروسافت انجام می‌شود؛ گذرواژه ایمیل هرگز در
   سایت گرفته نمی‌شود و پیام‌ها فقط خواندنی هستند.
   ───────────────────────────────────────────────────────────── */

const PAGE_SIZE = 20;

export function MailPage() {
  const { serverMode, notify, refreshMail } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<MailStatus | null>(null);
  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [selected, setSelected] = useState<MailMessageDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const connected = Boolean(status?.connected);

  const load = useCallback(async () => {
    if (!serverMode) {
      setStatus({ configured: false, connected: false, accountEmail: '', unreadCount: 0 });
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

  useEffect(() => {
    const result = searchParams.get('mail');
    if (!result) return;

    if (result === 'connected') notify('صندوق ایمیل سازمانی به اوت‌لوک متصل شد.', 'ok');
    else if (result === 'denied') notify('اتصال ایمیل لغو شد؛ اجازه دسترسی داده نشد.', 'warn');
    else notify('اتصال ایمیل انجام نشد؛ دوباره تلاش کنید.', 'danger');

    const next = new URLSearchParams(searchParams);
    next.delete('mail');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, notify]);

  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const { url } = await apiClient.api.mailAuthUrl();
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

  const unread = messages.filter((item) => !item.isRead).length;

  return (
    <>
      <PageHeader
        title="ایمیل سازمانی"
        subtitle="صندوق ورودی حساب اوت‌لوک شما، داخل سامانه چاپار"
        actions={
          <>
            <Button size="sm" variant="outline" icon="refresh" onClick={load} disabled={busy}>
              به‌روزرسانی
            </Button>
            {connected ? (
              <Button size="sm" variant="ghost" icon="close" onClick={disconnect} disabled={busy}>
                قطع اتصال
              </Button>
            ) : (
              <Button size="sm" variant="primary" icon="mail" onClick={connect} disabled={busy}>
                اتصال به اوت‌لوک
              </Button>
            )}
          </>
        }
      />

      {error ? (
        <div className="notice notice--danger mb-0" style={{ marginBottom: 16 }} role="alert">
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
                  اتصال اوت‌لوک با امنیت بالا در سرور انجام می‌شود: مرورگر شما به صفحه ورود مایکروسافت
                  می‌رود، اجازه دسترسی «خواندن ایمیل» را می‌دهد و سامانه فقط پیام‌های صندوق ورودی را
                  نشان می‌دهد. برای فعال‌کردن این بخش، سرور و دیتابیس را بالا بیاورید و تنظیمات
                  مایکروسافت را در فایل <span className="num">.env</span> بگذارید.
                </div>
              </div>
            </div>
            <div className="notice mt-14">
              <Icon name="info" size={16} />
              <div>
                راهنما و مراحل ساخت اپلیکیشن مایکروسافت در <span className="strong">README</span> و
                فایل <span className="num">.env.example</span> آمده است. تا آن زمان، همه بخش‌های دیگر
                سامانه در همین مرورگر کار می‌کنند.
              </div>
            </div>
          </div>
        </section>
      ) : status && !status.configured ? (
        <section className="card">
          <div className="card__body">
            <div className="mail-intro">
              <div className="empty__icon">
                <Icon name="mail" size={24} />
              </div>
              <div>
                <div className="card__title">اتصال اوت‌لوک هنوز در سرور تنظیم نشده است</div>
                <div className="small muted" style={{ lineHeight: 1.9 }}>
                  این مقادیر را در فایل <span className="num">.env</span> سرور بگذارید و سرور را دوباره
                  اجرا کنید: <span className="num">MICROSOFT_CLIENT_ID</span>،{' '}
                  <span className="num">MICROSOFT_CLIENT_SECRET</span> و{' '}
                  <span className="num">MICROSOFT_REDIRECT_URI</span>. مراحل ساخت اپلیکیشن در
                  پرتال Azure و دسترسی <span className="num">Mail.Read</span> در README توضیح داده شده
                  است.
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : !connected ? (
        <section className="card">
          <div className="card__body">
            <div className="mail-connect">
              <div className="mail-connect__mark">
                <Icon name="mail" size={26} />
              </div>
              <div className="card__title">حساب اوت‌لوک خود را وصل کنید</div>
              <div className="small muted" style={{ lineHeight: 1.9, maxWidth: 520 }}>
                روی «اتصال به اوت‌لوک» بزنید؛ صفحه ورود مایکروسافت باز می‌شود. با ایمیل و گذرواژه
                سازمانی وارد شوید و اجازه خواندن ایمیل را بدهید. گذرواژه شما در سامانه چاپار ذخیره
                نمی‌شود؛ فقط توکن دسترسی (رمزنگاری‌شده) نگه‌داری می‌شود.
              </div>
              <div className="btn-group mt-14">
                <Button variant="primary" icon="mail" onClick={connect} disabled={busy}>
                  {busy ? 'در حال اتصال…' : 'اتصال به اوت‌لوک'}
                </Button>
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
