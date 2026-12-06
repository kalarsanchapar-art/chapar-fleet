import crypto from 'node:crypto';

/* ─────────────────────────────────────────────────────────────
   بارکد اختصاصی خودرو (نسخه ۲٫۰)
   هر خودرو یک شناسه بارکد یکتا و غیرقابل حدس دارد که در دیتابیس
   نگهداری می‌شود. تصویر بارکد از همان شناسه ساخته می‌شود (Code 128B)
   تا هم چاپ باکیفیت باشد و هم با دوربین موبایل اسکن شود.
   ───────────────────────────────────────────────────────────── */

/** پیشوند ثابت شناسه؛ شناسه با حروف و ارقام لاتین است تا Code128B ساده بماند. */
export const BARCODE_PREFIX = 'CHP';

/** طول بخش تصادفی شناسه (هگز)؛ ۶۴ بیت تصادف، حدس‌زدن را ناممکن می‌کند. */
const BARCODE_RANDOM_BYTES = 8;

/** عرض هر ماژول در تصویر SVG (پیکسل) — برای چاپ و اسکن کافی است. */
const MODULE_WIDTH = 3;
const QUIET_MODULES = 12;

/** الگوی عرض‌های Code 128؛ هر رقم تعداد ماژول‌های میله/فاصله است. */
const CODE128_WIDTHS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_B = 104;
const STOP = 106;

/** همه الگوها جز «توقف» ۱۱ ماژول هستند؛ این بررسی اشتباه تایپی را همان‌جا نشان می‌دهد. */
CODE128_WIDTHS.forEach((pattern, value) => {
  const modules = [...pattern].reduce((sum, digit) => sum + Number(digit), 0);
  if (modules !== (value === STOP ? 13 : 11)) {
    throw new Error(`الگوی Code128 برای مقدار ${value} نامعتبر است.`);
  }
});

/** شناسه بارکد تازه برای یک خودرو؛ فقط یک بار ساخته و ذخیره می‌شود. */
export function generateBarcodeToken() {
  return `${BARCODE_PREFIX}${crypto.randomBytes(BARCODE_RANDOM_BYTES).toString('hex').toUpperCase()}`;
}

/** ورودی اسکن یا تایپ دستی را به شکل یکسان تبدیل می‌کند. */
export function normalizeBarcodeCode(value) {
  return String(value || '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .toUpperCase();
}

/** شناسه معتبر: پیشوند CHAPAR و دست‌کم ۸ نویسه لاتین/رقم. */
export function isBarcodeCodeShape(value) {
  const code = normalizeBarcodeCode(value);
  return /^CHP[A-Z0-9]{8,40}$/.test(code);
}

/** میله‌های بارکد Code 128B در واحد ماژول. */
export function code128Bars(value) {
  const text = String(value || '');
  if (!text) throw new Error('شناسه بارکد خالی است.');

  const values = [];
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code < 32 || code > 126) {
      throw new Error('شناسه بارکد فقط از حروف و ارقام لاتین ساخته می‌شود.');
    }
    values.push(code - 32);
  }

  let checksum = START_B;
  values.forEach((code, index) => {
    checksum += code * (index + 1);
  });

  const sequence = [START_B, ...values, checksum % 103, STOP];
  const bars = [];
  let position = QUIET_MODULES;
  for (const code of sequence) {
    const widths = CODE128_WIDTHS[code];
    [...widths].forEach((digit, index) => {
      const width = Number(digit);
      if (index % 2 === 0) bars.push({ x: position, width });
      position += width;
    });
  }

  return { bars, modules: position + QUIET_MODULES };
}

const escapeXml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * تصویر SVG بارکد خودرو.
 * این تصویر هم روی خودرو چاپ می‌شود و هم داخل برنامه نمایش داده می‌شود؛
 * شماره پلاک هم زیر آن می‌آید تا شناسایی چشمی ساده باشد.
 */
export function barcodeSvg(code, { plateText = '', title = 'CHAPAR FLEET' } = {}) {
  const { bars, modules } = code128Bars(code);
  const barHeight = 150;
  const topPad = 34;
  const codeFont = 30;
  const plateFont = 34;
  const width = modules * MODULE_WIDTH;
  const height = topPad + barHeight + 46 + (plateText ? plateFont + 16 : 0) + 20;
  const barTop = topPad;

  const rectangles = bars
    .map((bar) => `<rect x="${bar.x * MODULE_WIDTH}" y="${barTop}" width="${bar.width * MODULE_WIDTH}" height="${barHeight}"/>`)
    .join('');
  const codeY = barTop + barHeight + 32;
  const plateY = height - 22;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="بارکد اختصاصی خودرو">`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    `<text x="${width / 2}" y="${topPad - 10}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="20" letter-spacing="4" fill="#5a6b80">${escapeXml(title)}</text>`,
    `<g fill="#0f1c2e" shape-rendering="crispEdges">${rectangles}</g>`,
    `<text x="${width / 2}" y="${codeY}" text-anchor="middle" font-family="Menlo, monospace" font-size="${codeFont}" letter-spacing="3" fill="#0f1c2e">${escapeXml(code)}</text>`,
    plateText
      ? `<text x="${width / 2}" y="${plateY}" text-anchor="middle" font-family="Vazirmatn, Tahoma, sans-serif" font-size="${plateFont}" fill="#0f1c2e">${escapeXml(plateText)}</text>`
      : '',
    '</svg>',
  ]
    .filter(Boolean)
    .join('');
}

/** ساخت فایل PDF ساده و سبک؛ میله‌ها برداری هستند تا چاپ تمیز باشد. */
function buildPdf(content, width, height) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width.toFixed(2)} ${height.toFixed(2)}] `
      + '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/**
 * برچسب PDF بارکد برای چاپ و نصب روی خودرو.
 * اندازه برچسب ۷۰×۴۰ میلی‌متر است تا چاپگرهای برچسب آن را بپذیرند.
 */
export function barcodePdf(code, { title = 'CHAPAR FLEET' } = {}) {
  const millimeter = 72 / 25.4;
  const width = 70 * millimeter;
  const height = 40 * millimeter;
  const margin = 4 * millimeter;
  const { bars, modules } = code128Bars(code);

  const moduleWidth = (width - margin * 2) / modules;
  const barHeight = 16 * millimeter;
  const barBottom = height - margin - 10 * millimeter;
  const barTop = barBottom + barHeight;

  const operations = ['0.06 0.11 0.18 rg'];
  for (const bar of bars) {
    const x = margin + bar.x * moduleWidth;
    const barWidth = bar.width * moduleWidth;
    operations.push(`${x.toFixed(2)} ${barBottom.toFixed(2)} ${barWidth.toFixed(2)} ${barHeight.toFixed(2)} re f`);
  }

  const text = (value, size, y) => {
    const estimated = value.length * size * 0.56;
    return `BT /F1 ${size} Tf ${(width / 2 - estimated / 2).toFixed(2)} ${y.toFixed(2)} Td (${value}) Tj ET`;
  };
  operations.push('0.35 0.42 0.5 rg', text(title, 7, barTop + 3));
  operations.push('0.06 0.11 0.18 rg', text(code, 9, margin + 1));

  return buildPdf(operations.join('\n'), width, height);
}
