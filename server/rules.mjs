/* ─────────────────────────────────────────────────────────────
   قواعد بازرسی — همان قواعد سمت کاربر، برای اعتبارسنجی نهایی
   روی سرور. تاریخ‌ها بر مبنای ساعت رسمی ایران (UTC+3:30) سنجیده
   می‌شوند تا با نمایش کاربر یکسان باشد.
   ───────────────────────────────────────────────────────────── */

export const INSPECTION_INTERVAL_DAYS = 7;
/** وضعیت ردیاب بررسی نمی‌شود؛ فقط دوربین، کپسول و چراغ‌ها سنجیده می‌شوند. */
export const EQUIPMENT_KEYS = ['camera', 'fireExtinguisher', 'lights'];

const TEHRAN_OFFSET_MINUTES = 210; // +03:30

/** ISO → 'YYYY-MM-DD' بر اساس تقویم تهران */
export function dateKeyInTehran(iso) {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const shifted = new Date(time + TEHRAN_OFFSET_MINUTES * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function addDaysKey(key, days) {
  const [year, month, day] = String(key).split('-').map(Number);
  const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1, 12, 0, 0));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function diffDays(aKey, bKey) {
  const a = Date.parse(`${aKey}T12:00:00Z`);
  const b = Date.parse(`${bKey}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((a - b) / 86400000);
}

export function equipmentDefects(inspection) {
  return EQUIPMENT_KEYS.filter((key) => {
    const status = inspection[key];
    return status === 'faulty' || status === 'missing';
  });
}

export function isSuccessful(inspection) {
  return equipmentDefects(inspection).length === 0;
}

function sortDesc(list) {
  return [...list].sort(
    (a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime(),
  );
}

/**
 * وضعیت مجاز بودن ثبت بازرسی برای یک خودرو.
 * history: آرایه‌ای از { inspectedAt, camera, gps, fireExtinguisher, lights }
 */
export function eligibility(history, inspectedAtIso) {
  const today = dateKeyInTehran(inspectedAtIso);
  const sorted = sortDesc(history);
  const last = sorted[0] ?? null;
  const lastSuccessful = sorted.find(isSuccessful) ?? null;
  const nextDueDate = lastSuccessful
    ? addDaysKey(dateKeyInTehran(lastSuccessful.inspectedAt), INSPECTION_INTERVAL_DAYS)
    : null;
  const sameDay = sorted.some((item) => dateKeyInTehran(item.inspectedAt) === today);

  if (sameDay) {
    return {
      kind: 'duplicate',
      reasonRequired: true,
      canSubmitRegular: false,
      message:
        'برای این خودرو امروز بازرسی ثبت شده است؛ ثبت بازرسی دوباره در یک روز فقط با ذکر دلیل امکان‌پذیر است.',
      nextDueDate,
    };
  }

  if (!last) {
    return { kind: 'first', reasonRequired: false, canSubmitRegular: true, message: '', nextDueDate };
  }

  if (nextDueDate && diffDays(today, nextDueDate) > 0) {
    return {
      kind: 'early',
      reasonRequired: true,
      canSubmitRegular: true,
      message: 'موعد بازرسی دوره‌ای فرا نرسیده است؛ ثبت فقط با ذکر دلیل امکان‌پذیر است.',
      nextDueDate,
    };
  }

  return { kind: 'due', reasonRequired: false, canSubmitRegular: true, message: '', nextDueDate };
}

export function inspectionResult(payload) {
  return equipmentDefects(payload).length > 0 ? 'failed' : 'passed';
}

export const EQUIPMENT_STATUSES = ['ok', 'faulty', 'missing', 'na'];
export const SHIFTS = ['A', 'B', 'C'];
