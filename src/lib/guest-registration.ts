const FARSI_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeIranianDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(FARSI_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)));
}

export function normalizeNationalIdInput(value: string): string {
  return normalizeIranianDigits(value).replace(/\D/g, '').slice(0, 10);
}

export function isValidIranianNationalId(value: string): boolean {
  const raw = normalizeIranianDigits(value).trim();
  if (!/^[\d\s-]+$/.test(raw)) return false;
  const nationalId = raw.replace(/\D/g, '');
  if (!/^\d{10}$/.test(nationalId) || /^(\d)\1{9}$/.test(nationalId)) return false;

  const check = Number(nationalId[9]);
  const sum = nationalId
    .slice(0, 9)
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (10 - index), 0);
  const remainder = sum % 11;
  return check === (remainder < 2 ? remainder : 11 - remainder);
}

export function normalizeIranianMobile(value: string): string {
  let mobile = normalizeIranianDigits(value).replace(/\D/g, '');
  if (mobile.startsWith('0098') && mobile.length === 14) mobile = `0${mobile.slice(4)}`;
  else if (mobile.startsWith('98') && mobile.length === 12) mobile = `0${mobile.slice(2)}`;
  else if (mobile.startsWith('9') && mobile.length === 10) mobile = `0${mobile}`;
  return mobile;
}

export function isValidIranianMobile(value: string): boolean {
  const raw = normalizeIranianDigits(value).trim();
  return /^[+\d()\s-]+$/.test(raw) && /^09\d{9}$/.test(normalizeIranianMobile(raw));
}
