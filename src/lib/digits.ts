/* ─────────────────────────────────────────────────────────────
   Digit helpers — the UI is Persian, inputs and storage stay Latin.
   ───────────────────────────────────────────────────────────── */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toFaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

export function faNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return toFaDigits(String(value));
}

export function toLatinDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

/** Normalises free text for tolerant matching (plate search, names). */
export function normalizeSearch(value: string): string {
  return toLatinDigits(String(value ?? ''))
    .replace(/[\u200c\u200d\u200e\u200f]/g, '')
    .replace(/[يك]/g, (c) => (c === 'ي' ? 'ی' : 'ک'))
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ـ]/g, '')
    .replace(/[-_.,/\\\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

export function compactSearch(value: string): string {
  return normalizeSearch(value).replace(/\s+/g, '');
}

export function onlyDigits(value: string, max = 6): string {
  return toLatinDigits(value).replace(/[^0-9]/g, '').slice(0, max);
}
