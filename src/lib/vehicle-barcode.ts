import { api } from './api';
import { formatPlate } from './plates';
import type { Plate } from '../types';

/* ─────────────────────────────────────────────────────────────
   دریافت، چاپ و تبدیل بارکد اختصاصی خودرو
   تصویر بارکد از سرور می‌آید؛ PNG و برچسب چاپی در همین دستگاه
   ساخته می‌شوند تا نیازی به ابزار بیرونی نباشد.
   ───────────────────────────────────────────────────────────── */

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('تصویر بارکد خوانده نشد.'));
    image.src = url;
  });
}

function safeFileName(value: string, fallback: string): string {
  const clean = String(value || '')
    .replace(/[^\p{L}\p{N}-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return clean || fallback;
}

/** نام فایل خروجی بر اساس پلاک و شناسه بارکد. */
export function barcodeFileName(plate: Plate, barcode: string, extension: string): string {
  return safeFileName(`chapar-barcode-${formatPlate(plate)}-${barcode}`, `chapar-barcode.${extension}`).concat(
    `.${extension}`,
  );
}

/** تصویر SVG بارکد به شکل متن؛ برای چاپ یا تبدیل به PNG. */
export async function fetchVehicleBarcodeSvg(vehicleId: string): Promise<string> {
  return api.vehicleBarcodeSvg(vehicleId);
}

/** دانلود تصویر PNG بارکد (سه برابر بزرگ‌تر برای چاپ تمیز). */
export async function downloadVehicleBarcodePng(
  vehicleId: string,
  fileName = 'chapar-barcode.png',
): Promise<void> {
  const blob = await api.vehicleBarcode(vehicleId);
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const sourceWidth = image.naturalWidth || image.width || 700;
    const sourceHeight = image.naturalHeight || image.height || 240;
    const scale = 3;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sourceWidth * scale);
    canvas.height = Math.round(sourceHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('ساخت تصویر PNG در این مرورگر ممکن نشد.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png', 1),
    );
    if (!png) throw new Error('ساخت تصویر PNG در این مرورگر ممکن نشد.');
    saveBlob(png, fileName);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** دانلود برچسب PDF آماده چاپ (۷۰×۴۰ میلی‌متر). */
export async function downloadVehicleBarcodePdf(
  vehicleId: string,
  fileName = 'chapar-barcode.pdf',
): Promise<void> {
  saveBlob(await api.vehicleBarcodePdf(vehicleId), fileName);
}

const escapeHtml = (value: string): string =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * چاپ برچسب بارکد با چاپگر سیستم.
 * اندازه صفحه همان برچسب ۷۰×۴۵ میلی‌متر است و پس از بسته‌شدن پنجره
 * چاپ، کاربر می‌تواند برچسب را روی خودرو نصب کند.
 */
export function printVehicleBarcodeLabel(svgMarkup: string, title: string): void {
  const win = window.open('', '_blank');
  if (!win) throw new Error('پنجره چاپ باز نشد؛ مسدودکننده پنجره‌های بازشو را غیرفعال کنید.');
  win.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: 70mm 45mm; margin: 3mm; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  .label { width: 64mm; height: 39mm; display: flex; align-items: center; justify-content: center; }
  .label svg { width: 100%; height: auto; display: block; }
</style>
</head><body><div class="label">${svgMarkup}</div>
<script>
  window.onload = function () { window.setTimeout(function () { window.print(); }, 250); };
</script>
</body></html>`);
  win.document.close();
}
