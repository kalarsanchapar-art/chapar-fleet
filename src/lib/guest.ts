import { toFaDigits } from './digits';
import { addDaysKey } from './dates';

/* ─────────────────────────────────────────────────────────────
   نمایش زمان و پلاک در ماژول «ثبت ورود مهمان»
   همه زمان‌ها به وقت تهران (Asia/Tehran) نمایش داده می‌شوند،
   مستقل از منطقه زمانی دستگاه کاربر.
   ───────────────────────────────────────────────────────────── */

export const GUEST_TIME_ZONE = 'Asia/Tehran';

const longDateFormatter = new Intl.DateTimeFormat('fa-IR', {
  timeZone: GUEST_TIME_ZONE,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

const shortDateFormatter = new Intl.DateTimeFormat('fa-IR', {
  timeZone: GUEST_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const timeFormatter = new Intl.DateTimeFormat('fa-IR', {
  timeZone: GUEST_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function asDate(iso: string): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatTehranDate(iso: string, style: 'long' | 'short' = 'long'): string {
  const date = asDate(iso);
  if (!date) return '—';
  return style === 'short' ? shortDateFormatter.format(date) : longDateFormatter.format(date);
}

export function formatTehranTime(iso: string): string {
  const date = asDate(iso);
  if (!date) return '—';
  return timeFormatter.format(date);
}

/** تاریخ امروز به وقت تهران به شکل YYYY-MM-DD (برای فیلترهای گزارش). */
export function tehranTodayKey(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: GUEST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

export type GuestPeriod = 'day' | 'week' | 'month' | 'all';

/** بازه‌های آماده گزارش روزانه، هفتگی و ماهانه. */
export function guestPeriodRange(period: GuestPeriod): { entryFrom: string; entryTo: string } {
  const today = tehranTodayKey();
  if (period === 'day') return { entryFrom: today, entryTo: today };
  if (period === 'week') return { entryFrom: addDaysKey(today, -6), entryTo: today };
  if (period === 'month') return { entryFrom: addDaysKey(today, -29), entryTo: today };
  return { entryFrom: '', entryTo: '' };
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—';
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${toFaDigits(rest)} دقیقه`;
  if (rest === 0) return `${toFaDigits(hours)} ساعت`;
  return `${toFaDigits(hours)} ساعت و ${toFaDigits(rest)} دقیقه`;
}

/** پلاک استانداردشده مهمان با اعداد فارسی. */
export function guestPlateLabel(visit: { plateText: string }): string {
  return visit.plateText ? toFaDigits(visit.plateText) : '—';
}

/** آدرس عمومی فرم ثبت مهمان برای استفاده روی دستگاه گیت. */
export function guestEntryUrl(): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/guest`;
}
