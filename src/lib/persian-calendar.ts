import { toDateKey } from './dates';

/* ─────────────────────────────────────────────────────────────
   تقویم شمسی (جلالی) و میلادی
   همه محاسبات با API استاندارد Intl انجام می‌شود؛ هیچ کتابخانه
   تاریخ اضافه‌ای لازم نیست و نتیجه همیشه با تقویم سیستم درست است.
   ───────────────────────────────────────────────────────────── */

const JALALI = 'fa-IR-u-ca-persian';
const JALALI_NUMERIC = 'en-US-u-ca-persian';
const GREGORIAN = 'fa-IR-u-ca-gregory';

const fmtJalaliLong = new Intl.DateTimeFormat(JALALI, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const fmtJalaliShort = new Intl.DateTimeFormat(JALALI, { day: 'numeric', month: 'long' });

const fmtJalaliMonth = new Intl.DateTimeFormat(JALALI, { month: 'long', year: 'numeric' });

const fmtGregorianLong = new Intl.DateTimeFormat(GREGORIAN, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const fmtGregorianShort = new Intl.DateTimeFormat(GREGORIAN, { day: 'numeric', month: 'short' });

const fmtClock = new Intl.DateTimeFormat('fa-IR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const fmtClockSeconds = new Intl.DateTimeFormat('fa-IR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const fmtParts = new Intl.DateTimeFormat(JALALI_NUMERIC, {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export interface PersianParts {
  year: number;
  month: number;
  day: number;
}

export interface CalendarDay {
  key: string;
  day: number;
  isToday: boolean;
}

export interface CalendarGrid {
  title: string;
  weekdays: string[];
  cells: (CalendarDay | null)[];
}

/** هفته در ایران از شنبه شروع می‌شود. */
const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

const DAY_MS = 86400000;

export function persianParts(date: Date): PersianParts {
  const parts = fmtParts.formatToParts(date);
  const pick = (type: string) => {
    const found = parts.find((part) => part.type === type);
    return Number(found?.value ?? 0) || 0;
  };
  return { year: pick('year'), month: pick('month'), day: pick('day') };
}

/** تاریخ میلادی متناظر با یک تاریخ شمسی (بدون وابستگی به کتابخانه بیرونی). */
export function toGregorianDate(year: number, month: number, day: number): Date {
  const base = new Date(year + 621, month - 1, day, 12, 0, 0, 0);
  for (let offset = -45; offset <= 45; offset += 1) {
    const candidate = new Date(base.getTime() + offset * DAY_MS);
    const parts = persianParts(candidate);
    if (parts.year === year && parts.month === month && parts.day === day) return candidate;
  }
  return base;
}

function shiftMonth(year: number, month: number, offset: number): { year: number; month: number } {
  let nextYear = year;
  let nextMonth = month + offset;
  while (nextMonth > 12) {
    nextMonth -= 12;
    nextYear += 1;
  }
  while (nextMonth < 1) {
    nextMonth += 12;
    nextYear -= 1;
  }
  return { year: nextYear, month: nextMonth };
}

export function calendarGrid(today: Date, monthOffset = 0): CalendarGrid {
  const current = persianParts(today);
  const target = shiftMonth(current.year, current.month, monthOffset);
  const start = toGregorianDate(target.year, target.month, 1);
  const next =
    target.month === 12
      ? toGregorianDate(target.year + 1, 1, 1)
      : toGregorianDate(target.year, target.month + 1, 1);
  const length = Math.max(28, Math.round((next.getTime() - start.getTime()) / DAY_MS));
  const lead = (start.getDay() + 1) % 7;
  const todayKey = toDateKey(today);

  const cells: (CalendarDay | null)[] = [];
  for (let index = 0; index < lead; index += 1) cells.push(null);
  for (let day = 1; day <= length; day += 1) {
    const date = new Date(start.getTime() + (day - 1) * DAY_MS);
    const key = toDateKey(date);
    cells.push({ key, day, isToday: key === todayKey });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  return {
    title: fmtJalaliMonth.format(start),
    weekdays: WEEKDAYS,
    cells,
  };
}

export function formatJalaliLong(date: Date): string {
  return fmtJalaliLong.format(date);
}

export function formatJalaliShort(date: Date): string {
  return fmtJalaliShort.format(date);
}

export function formatJalaliMonth(date: Date): string {
  return fmtJalaliMonth.format(date);
}

export function formatGregorianLong(date: Date): string {
  return fmtGregorianLong.format(date);
}

export function formatGregorianShort(date: Date): string {
  return fmtGregorianShort.format(date);
}

export function formatClock(date: Date, withSeconds = false): string {
  return withSeconds ? fmtClockSeconds.format(date) : fmtClock.format(date);
}
