import type { Plate } from '../types';
import { emptyPlate, latinLetterOf, PLATE_LETTERS, PLATE_REGIONS } from './plates';
import { toLatinDigits } from './digits';

/* ─────────────────────────────────────────────────────────────
   درون‌ریزی گروهی خودروها از فایل CSV
   ستون‌ها (به ترتیب): پلاک، نام راننده، نام مالک،
   شماره اموال دوربین، شماره اموال ردیاب، وضعیت فعال
   ───────────────────────────────────────────────────────────── */

export interface ImportRow {
  line: number;
  plate: Plate;
  driverName: string;
  ownerName: string;
  cameraAsset: string;
  gpsAsset: string;
  active: boolean;
  errors: string[];
}

/** پلاک فارسی مثل «۷۲ س ۵۷۷ ایران ۳۰» یا «72س577 ایران30» را تجزیه می‌کند. */
export function parseImportedPlate(text: string): Plate | null {
  const latin = toLatinDigits(text).replace(/\s+/g, ' ').trim();
  const core = latin.match(/(\d{2})\s*([^\s\d]+)\s*(\d{3})/);
  if (!core) return null;

  const letter = PLATE_LETTERS.find((item) => item.letter === core[2]);
  if (!letter) return null;

  const region = latin.match(/ایران\s*(\d{2})/) ?? latin.match(/(\d{2})\s*$/);
  const plate = emptyPlate();
  plate.left = core[1];
  plate.letter = letter.letter;
  plate.right = core[3];
  plate.region = region && PLATE_REGIONS.includes(region[1]) ? region[1] : '';
  return plate;
}

/** CSV با جداکننده کاما؛ مقدارهای داخل «» پشتیبانی می‌شوند. */
export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseActive(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return !['خیر', 'no', 'false', '0', 'غیرفعال'].includes(normalized);
}

/** متن CSV را به ردیف‌های بررسی‌شده تبدیل می‌کند؛ ردیف‌های خطادار مشخص می‌شوند. */
export function parseVehicleCsv(text: string): ImportRow[] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) return [];

  const rows: ImportRow[] = [];
  // ردیف نخست سرستون است؛ اگر پلاک ندارد، سرستون فرض می‌شود.
  const startIndex = /پلاک/.test(lines[0]) ? 1 : 0;

  for (let index = startIndex; index < lines.length; index += 1) {
    const cells = splitCsvLine(lines[index]);
    const [plateText = '', driverName = '', ownerName = '', cameraAsset = '', gpsAsset = '', active = ''] = cells;
    const plate = parseImportedPlate(plateText) ?? emptyPlate();
    const errors: string[] = [];

    if (!parseImportedPlate(plateText)) errors.push('پلاک نامعتبر است');
    if (!driverName) errors.push('نام راننده خالی است');
    if (!ownerName) errors.push('نام مالک خالی است');
    if (!cameraAsset) errors.push('شماره اموال دوربین خالی است');
    if (!gpsAsset) errors.push('شماره اموال ردیاب خالی است');

    rows.push({
      line: index + 1,
      plate,
      driverName,
      ownerName,
      cameraAsset,
      gpsAsset,
      active: parseActive(active),
      errors,
    });
  }

  return rows;
}

/** نمونه‌ی فایل برای دانلود، با همان ستون‌ها. */
export function vehicleCsvTemplate(): string {
  return [
    'پلاک,نام راننده,نام مالک,شماره اموال دوربین,شماره اموال ردیاب,وضعیت فعال',
    '۷۲ س ۵۷۷ ایران ۳۰,علی رضایی,شرکت کالا رسان چاپار,CAM-1404-0001,GPS-1404-0001,بله',
  ].join('\r\n');
}

export { latinLetterOf };
