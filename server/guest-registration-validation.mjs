const FARSI_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeIranianDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(FARSI_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)));
}

export function normalizeIranianNationalId(value) {
  return normalizeIranianDigits(value).replace(/\D/g, '');
}

export function isValidIranianNationalId(value) {
  const raw = normalizeIranianDigits(value).trim();
  if (!/^[\d\s-]+$/.test(raw)) return false;
  const nationalId = normalizeIranianNationalId(raw);
  if (!/^\d{10}$/.test(nationalId) || /^(\d)\1{9}$/.test(nationalId)) return false;

  const check = Number(nationalId[9]);
  const sum = nationalId
    .slice(0, 9)
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (10 - index), 0);
  const remainder = sum % 11;
  return check === (remainder < 2 ? remainder : 11 - remainder);
}

export function normalizeIranianMobile(value) {
  let mobile = normalizeIranianDigits(value).replace(/\D/g, '');
  if (mobile.startsWith('0098') && mobile.length === 14) mobile = `0${mobile.slice(4)}`;
  else if (mobile.startsWith('98') && mobile.length === 12) mobile = `0${mobile.slice(2)}`;
  else if (mobile.startsWith('9') && mobile.length === 10) mobile = `0${mobile}`;
  return mobile;
}

export function isValidIranianMobile(value) {
  const raw = normalizeIranianDigits(value).trim();
  return /^[+\d()\s-]+$/.test(raw) && /^09\d{9}$/.test(normalizeIranianMobile(raw));
}

export function isValidGregorianDate(value) {
  const date = normalizeIranianDigits(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function isGuestRegistrationStatus(value) {
  return value === 'pending' || value === 'approved' || value === 'rejected';
}

function cleanText(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function cleanNotes(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 2000);
}

function tehranDateTime(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`;
}

export function validateGuestRegistration(input, now = new Date()) {
  const firstName = cleanText(input?.firstName, 80);
  const lastName = cleanText(input?.lastName, 80);
  const rawNationalId = cleanText(input?.nationalId, 20);
  const nationalId = normalizeIranianNationalId(rawNationalId);
  const rawMobile = cleanText(input?.mobile, 24);
  const mobile = normalizeIranianMobile(rawMobile);
  const organization = cleanText(input?.organization, 160);
  const visitReason = cleanText(input?.visitReason, 1000);
  const hostUnit = cleanText(input?.hostUnit, 160);
  const visitDate = normalizeIranianDigits(cleanText(input?.visitDate, 10));
  const visitTime = normalizeIranianDigits(cleanText(input?.visitTime, 5));
  const notes = cleanNotes(input?.notes);

  if (!firstName || !/[\p{L}]/u.test(firstName)) throw new Error('نام را کامل وارد کنید.');
  if (!lastName || !/[\p{L}]/u.test(lastName)) throw new Error('نام خانوادگی را کامل وارد کنید.');
  if (!isValidIranianNationalId(rawNationalId)) throw new Error('کد ملی معتبر نیست.');
  if (!isValidIranianMobile(rawMobile)) throw new Error('شماره تلفن همراه معتبر نیست.');
  if (organization.length < 2) throw new Error('نام شرکت یا سازمان را وارد کنید.');
  if (visitReason.length < 3) throw new Error('علت مراجعه را کامل وارد کنید.');
  if (hostUnit.length < 2) throw new Error('شخص یا واحد مورد ملاقات را وارد کنید.');
  if (!isValidGregorianDate(visitDate)) throw new Error('تاریخ مراجعه معتبر نیست.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(visitTime)) throw new Error('ساعت مراجعه معتبر نیست.');
  if (`${visitDate}T${visitTime}` < tehranDateTime(now)) {
    throw new Error('تاریخ و ساعت مراجعه نمی‌تواند در گذشته باشد.');
  }

  return {
    firstName,
    lastName,
    nationalId,
    mobile,
    organization,
    visitReason,
    hostUnit,
    visitDate,
    visitTime,
    notes,
  };
}
