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

/**
 * پلاک را به شکل استاندارد تبدیل می‌کند.
 * key  → کلید یکتا برای جلوگیری از ثبت تکراری (مثل «12ب34511»)
 * text → شکل نمایشی استاندارد (مثل «12 ب 345 — ایران 11»)
 */
export function normalizeGuestPlate(input) {
  const cleaned = normalizeLetters(toLatinDigits(input))
    .replace(/ایران/gi, ' ')
    .replace(/\biran\b/gi, ' ')
    .toLowerCase();
  const compact = cleaned.replace(/[^0-9a-z\u0600-\u06FF]/g, '');
  const digits = (compact.match(/[0-9]/g) || []).join('');
  const match = compact.match(/^(\d{2})([^\d]+)(\d{5})$/u);

  let left = '';
  let letter = '';
  let right = '';
  let region = '';
  if (match) {
    const [, prefix, letterToken, suffix] = match;
    left = prefix;
    right = suffix.slice(0, 3);
    region = suffix.slice(3, 5);
    if (letterToken.length === 1 && PERSIAN_LETTERS.includes(letterToken)) {
      letter = letterToken;
    } else {
      const latinAlias = LATIN_ALIASES.find(([latin]) => latin === letterToken);
      letter = latinAlias?.[1] || '';
    }
  }

  const valid = Boolean(match && letter && digits.length === 7);
  const key = valid ? `${left}${letter}${right}${region}` : compact;
  const text = valid
    ? `${left} ${letter} ${right} — ایران ${region}`
    : cleaned.replace(/\s+/g, ' ').trim();

  return {
    key: String(key || '').slice(0, 32),
    text: String(text || key).slice(0, 80),
    left,
    letter,
    right,
    region,
    digits,
    valid,
  };
}
