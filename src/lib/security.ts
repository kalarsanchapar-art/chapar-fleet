/* ─────────────────────────────────────────────────────────────
   کمک‌کننده‌های امنیتی سمت مرورگر
   (سیاست گذرواژه، نرمال‌سازی شناسه ورود و تبدیل ایمن HTML ایمیل)
   ───────────────────────────────────────────────────────────── */

/** نشست پس از این مدت بی‌فعالیتی (۳۰ دقیقه) خودکار بسته می‌شود. */
export const SESSION_IDLE_MS = 30 * 60 * 1000;

export interface PasswordCheck {
  ok: boolean;
  message?: string;
}

/** همان سیاست سمت سرور: حداقل ۸ نویسه، شامل حرف و رقم. */
export function checkPasswordStrength(password: string): PasswordCheck {
  const value = String(password ?? '');
  if (value.length < 8) return { ok: false, message: 'گذرواژه باید حداقل ۸ نویسه باشد.' };
  if (value.length > 128) return { ok: false, message: 'گذرواژه نباید بیش از ۱۲۸ نویسه باشد.' };
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return { ok: false, message: 'گذرواژه باید شامل حرف و رقم باشد.' };
  }
  return { ok: true };
}

export function normalizeIdentifier(value: string): string {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value ?? '').trim());
}

/** پیام خطای سرویس را کوتاه و بدون جزئیات فنی نگه می‌دارد. */
export function safeErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : '';
  const clean = message.replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  return clean.length > 240 ? `${clean.slice(0, 238)}…` : clean;
}

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&zwnj;': '\u200c',
};

/**
 * متن ساده از HTML ایمیل. HTML دور هرگز در صفحه اجرا نمی‌شود؛
 * فقط متن آن نمایش داده می‌شود تا اسکریپت یا تصویر ردیاب اجرا نشود.
 */
export function htmlToText(html: string): string {
  const value = String(html ?? '');
  if (!value) return '';
  if (typeof DOMParser === 'undefined') {
    return value
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;/g, (entity) => ENTITIES[entity] ?? ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  const doc = new DOMParser().parseFromString(value, 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, img, link').forEach((node) => node.remove());
  doc.querySelectorAll('br').forEach((node) => node.replaceWith('\n'));
  doc.querySelectorAll('p, div, li, tr, h1, h2, h3, h4').forEach((node) => {
    node.append('\n');
  });
  return String(doc.body?.textContent ?? '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
