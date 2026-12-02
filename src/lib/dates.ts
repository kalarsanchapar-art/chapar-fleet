import { toFaDigits } from './digits';

/* ─────────────────────────────────────────────────────────────
   Dates — stored as ISO / date keys, always displayed in the
   Persian (Jalali) calendar through the platform Intl API.
   ───────────────────────────────────────────────────────────── */

const FA = 'fa-IR';

const dtfLong = new Intl.DateTimeFormat(FA, { year: 'numeric', month: 'long', day: 'numeric' });
const dtfShort = new Intl.DateTimeFormat(FA, { year: 'numeric', month: '2-digit', day: '2-digit' });
const dtfDateTime = new Intl.DateTimeFormat(FA, {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dtfTime = new Intl.DateTimeFormat(FA, { hour: '2-digit', minute: '2-digit' });
const dtfWeekday = new Intl.DateTimeFormat(FA, { weekday: 'long' });
const dtfMonthDay = new Intl.DateTimeFormat(FA, { month: 'short', day: 'numeric' });
const dtfYearMonth = new Intl.DateTimeFormat(FA, { year: 'numeric', month: 'long' });

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function fromDateKey(key: string): Date {
  const parts = String(key || '').split('-');
  const y = Number(parts[0]) || 1970;
  const m = Number(parts[1]) || 1;
  const d = Number(parts[2]) || 1;
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function addDaysKey(key: string, days: number): string {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

export function diffDays(aKey: string, bKey: string): number {
  return Math.round((fromDateKey(aKey).getTime() - fromDateKey(bKey).getTime()) / 86400000);
}

export function dateKeyOfIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return toDateKey(d);
}

export function formatDateKey(key: string, style: 'long' | 'short' = 'long'): string {
  if (!key) return '—';
  return style === 'short' ? dtfShort.format(fromDateKey(key)) : dtfLong.format(fromDateKey(key));
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '—';
  return dtfDateTime.format(d);
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '—';
  return dtfTime.format(d);
}

export function formatWeekday(key: string): string {
  return dtfWeekday.format(fromDateKey(key));
}

export function formatMonthDay(key: string): string {
  return dtfMonthDay.format(fromDateKey(key));
}

export function formatYearMonth(key: string): string {
  return dtfYearMonth.format(fromDateKey(key));
}

export function systemDateLabel(): string {
  const now = new Date();
  return `${dtfWeekday.format(now)} ${dtfLong.format(now)}`;
}

export function relativeDayLabel(key: string): string {
  const diff = diffDays(key, todayKey());
  if (diff === 0) return 'امروز';
  if (diff === 1) return 'فردا';
  if (diff === -1) return 'دیروز';
  if (diff > 1) return `${toFaDigits(diff)} روز آینده`;
  return `${toFaDigits(-diff)} روز گذشته`;
}

export function eachDayKeys(fromKey: string, toKey: string): string[] {
  const keys: string[] = [];
  if (!fromKey || !toKey) return keys;
  let cursor = fromKey;
  let guard = 0;
  while (guard < 400) {
    keys.push(cursor);
    if (cursor === toKey) break;
    cursor = addDaysKey(cursor, 1);
    guard += 1;
  }
  return keys;
}

/* ── form <input type="datetime-local"> helpers ─────────────── */

export function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function nowDateTimeLocal(): string {
  return toDateTimeLocalValue(new Date());
}

export function isoFromDateTimeLocal(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

export function dateKeyFromDateTimeLocal(value: string): string {
  return value.slice(0, 10);
}
