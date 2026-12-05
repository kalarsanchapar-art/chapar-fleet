/* ─────────────────────────────────────────────────────────────
   استانداردسازی پلاک خودرو برای ماژول «ثبت ورود مهمان».
   این فایل هیچ وابستگی‌ای ندارد تا آزمون‌ها بتوانند مستقیم آن را
   بررسی کنند و منطق یکسان در سرور استفاده شود.
   ───────────────────────────────────────────────────────────── */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/* حروف فارسی پلاک (همان مجموعه‌ای که در رابط کاربری استفاده می‌شود). */
const PERSIAN_LETTERS = 'ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهیآءأإؤئ';

/* معادل لاتین حروف برای وقتی که کاربر پلاک را با حروف انگلیسی وارد کند. */
const LATIN_ALIASES = [
  ['ch', 'چ'],
  ['sh', 'ش'],
  ['gh', 'ق'],
  ['kh', 'خ'],
  ['zh', 'ژ'],
  ['sad', 'ص'],
  ['zad', 'ض'],
  ['b', 'ب'],
  ['j', 'ج'],
  ['d', 'د'],
  ['s', 'س'],
  ['t', 'ط'],
  ['l', 'ل'],
  ['m', 'م'],
  ['n', 'ن'],
  ['v', 'و'],
  ['h', 'ه'],
  ['y', 'ی'],
  ['p', 'پ'],
  ['a', 'ا'],
  ['z', 'ز'],
  ['r', 'ر'],
  ['f', 'ف'],
  ['k', 'ک'],
  ['g', 'گ'],
];

export const GUEST_PLATE_DUPLICATE_MESSAGE = 'این شماره پلاک قبلاً در سامانه ثبت شده است.';
export const GUEST_PLATE_INVALID_MESSAGE = 'شماره پلاک خودرو معتبر نیست؛ آن را کامل وارد کنید.';

/** اعداد فارسی و عربی را به عدد لاتین تبدیل می‌کند تا مقایسه یکسان باشد. */
export function toLatinDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(AR_DIGITS.indexOf(digit)));
}

/** حروف عربی و نیم‌فاصله را به شکل استاندارد فارسی تبدیل می‌کند. */
function normalizeLetters(value) {
  return String(value ?? '')
    .replace(/\u064a/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/[\u0622\u0623\u0625]/g, 'ا')
    .replace(/[\u200c\u200d\u200e\u200f]/g, '');
}

function findPersianLetter(text) {
  for (const char of text) {
    if (PERSIAN_LETTERS.includes(char)) return char;
  }
  return '';
}

function findLatinLetter(text) {
  const lettersOnly = normalizeLetters(text).toLowerCase().replace(/[^a-z]/g, '');
  if (!lettersOnly) return '';
  for (const [latin, persian] of LATIN_ALIASES) {
    if (lettersOnly.includes(latin)) return persian;
  }
  return '';
}

/**
 * پلاک را به شکل استاندارد تبدیل می‌کند.
 * key  → کلید یکتا برای جلوگیری از ثبت تکراری (مثل «12ب34511»)
 * text → شکل نمایشی استاندارد (مثل «12 ب 345 — ایران 11»)
 */
export function normalizeGuestPlate(input) {
  const cleaned = normalizeLetters(toLatinDigits(input))
    .replace(/ایران/gi, ' ')
    .replace(/\biran\b/gi, ' ')
    .replace(/[^0-9a-zA-Z\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const digits = (cleaned.match(/[0-9]/g) || []).join('');
  const letter = findPersianLetter(cleaned) || findLatinLetter(cleaned);

  let left = '';
  let right = '';
  let region = '';
  if (digits.length >= 7) {
    left = digits.slice(0, 2);
    right = digits.slice(2, 5);
    region = digits.slice(5, 7);
  } else if (digits.length >= 5) {
    left = digits.slice(0, 2);
    right = digits.slice(2, 5);
  } else if (digits.length >= 2) {
    left = digits.slice(0, 2);
    right = digits.slice(2);
  } else if (digits.length === 1) {
    right = digits;
  }

  const compact = cleaned.toLowerCase().replace(/[^0-9a-z\u0600-\u06FF]/g, '');
  const key = letter && (left || right) ? `${left}${letter}${right}${region}` : compact;
  const text =
    letter && left && right
      ? `${left} ${letter} ${right}${region ? ` — ایران ${region}` : ''}`
      : cleaned || key;

  return {
    key: String(key || '').slice(0, 32),
    text: String(text || '').slice(0, 80),
    left,
    letter,
    right,
    region,
    digits,
    /* پلاک کامل: دو رقم، یک حرف، سه رقم و کد ایران (دو رقم). کد ایران برای یکتایی ضروری است. */
    valid: Boolean(letter) && left.length === 2 && right.length === 3 && region.length === 2,
  };
}
