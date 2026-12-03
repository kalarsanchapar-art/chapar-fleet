import { compactSearch, toFaDigits, toLatinDigits } from './digits';
import type { Plate, Vehicle } from '../types';

/* ─────────────────────────────────────────────────────────────
   Iranian licence plates: 12 ب 345 — ایران ۱۱
   ───────────────────────────────────────────────────────────── */

/* حروف پلاک: نخست ۱۳ حرف رسمی (پرمصرف)، سپس بقیه الفبای فارسی
   تا پلاک‌های آزاد و قدیمی هم قابل ثبت باشند. حرف «ع» هم اضافه شد. */
export const PLATE_LETTERS: { letter: string; latin: string }[] = [
  { letter: 'ب', latin: 'b' },
  { letter: 'ج', latin: 'j' },
  { letter: 'د', latin: 'd' },
  { letter: 'س', latin: 's' },
  { letter: 'ص', latin: 'sad' },
  { letter: 'ط', latin: 't' },
  { letter: 'ق', latin: 'gh' },
  { letter: 'ل', latin: 'l' },
  { letter: 'م', latin: 'm' },
  { letter: 'ن', latin: 'n' },
  { letter: 'و', latin: 'v' },
  { letter: 'ه', latin: 'h' },
  { letter: 'ی', latin: 'y' },
  { letter: 'آ', latin: 'a' },
  { letter: 'ا', latin: 'a' },
  { letter: 'پ', latin: 'p' },
  { letter: 'ت', latin: 't' },
  { letter: 'ث', latin: 's' },
  { letter: 'چ', latin: 'ch' },
  { letter: 'ح', latin: 'h' },
  { letter: 'خ', latin: 'kh' },
  { letter: 'ذ', latin: 'z' },
  { letter: 'ر', latin: 'r' },
  { letter: 'ز', latin: 'z' },
  { letter: 'ژ', latin: 'zh' },
  { letter: 'ش', latin: 'sh' },
  { letter: 'ض', latin: 'zad' },
  { letter: 'ظ', latin: 'z' },
  { letter: 'ع', latin: 'a' },
  { letter: 'غ', latin: 'gh' },
  { letter: 'ف', latin: 'f' },
  { letter: 'ک', latin: 'k' },
  { letter: 'گ', latin: 'g' },
];

export const PLATE_REGIONS = ['10', '11', '12', '19', '22', '27', '29', '31', '33', '36', '42', '44', '45', '53', '55', '58', '63', '66', '68', '74', '77', '82', '88', '91'];

export function emptyPlate(): Plate {
  return { left: '', letter: 'ب', right: '', region: '' };
}

export function latinLetterOf(letter: string): string {
  const found = PLATE_LETTERS.find((l) => l.letter === letter);
  return found ? found.latin : letter;
}

export function isPlateComplete(plate: Plate): boolean {
  return (
    plate.left.length === 2 &&
    plate.right.length === 3 &&
    plate.region.length === 2 &&
    Boolean(plate.letter)
  );
}

/** ۱۲ ب ۳۴۵ — ایران ۱۱ — for display and export */
export function formatPlate(plate: Plate): string {
  if (!plate || !isPlateComplete(plate)) return '—';
  return `${toFaDigits(plate.left)} ${plate.letter} ${toFaDigits(plate.right)} — ایران ${toFaDigits(
    plate.region,
  )}`;
}

/** 12ب34511 — compact, Persian letter kept, used for search */
export function plateSearchKey(plate: Plate): string {
  return compactSearch(`${plate.left}${plate.letter}${plate.right}${plate.region}`);
}

/** secondary key with the Latin transliteration of the letter, e.g. 12b345 */
export function plateLatinKey(plate: Plate): string {
  return compactSearch(`${plate.left}${latinLetterOf(plate.letter)}${plate.right}`);
}

export function platePlain(plate: Plate): string {
  return `${plate.left}${plate.letter}${plate.right}-${plate.region}`;
}

/** Accepts "۱۲ ب ۳۴۵", "12ب345", "ب 345", "345", "ایران ۱۱" … */
export function plateMatchesVehicle(plate: Plate, query: string): boolean {
  const q = compactSearch(query);
  if (!q) return true;
  const key = plateSearchKey(plate);
  const latin = plateLatinKey(plate);
  if (key.includes(q) || latin.includes(q)) return true;
  const digitsOnly = q.replace(/[^0-9]/g, '');
  if (digitsOnly.length >= 2) {
    return `${plate.left}${plate.right}${plate.region}`.includes(digitsOnly);
  }
  return false;
}

/** Best-effort parse of a free-text plate (used to prefill the register form). */
export function parsePlateText(text: string): Plate {
  const latin = toLatinDigits(text);
  const digits = latin.replace(/[^0-9]/g, '');
  const letter = PLATE_LETTERS.find((l) => latin.includes(l.letter));
  const plate = emptyPlate();
  plate.letter = letter ? letter.letter : 'ب';
  if (digits.length >= 7) {
    plate.left = digits.slice(0, 2);
    plate.right = digits.slice(2, 5);
    plate.region = digits.slice(5, 7);
  } else if (digits.length >= 5) {
    plate.left = digits.slice(0, 2);
    plate.right = digits.slice(2, 5);
    plate.region = digits.slice(5, 7);
  } else {
    plate.left = digits.slice(0, 2);
    plate.right = digits.slice(2, 5);
  }
  return plate;
}

export function searchVehicles(vehicles: Vehicle[], query: string): Vehicle[] {
  const q = query.trim();
  if (!q) return [];
  const normalized = compactSearch(q);
  const results = vehicles.filter((vehicle) => {
    if (plateMatchesVehicle(vehicle.plate, q)) return true;
    const haystack = compactSearch(
      `${vehicle.driverName} ${vehicle.ownerName} ${vehicle.cameraAsset} ${vehicle.gpsAsset}`,
    );
    if (haystack.includes(normalized)) return true;
    const platePlainText = compactSearch(
      `${vehicle.plate.left}${latinLetterOf(vehicle.plate.letter)}${vehicle.plate.right}`,
    );
    return platePlainText.includes(normalized);
  });
  return results;
}

export function findVehicleByPlate(vehicles: Vehicle[], plate: Plate): Vehicle | undefined {
  const key = plateSearchKey(plate);
  return vehicles.find((v) => plateSearchKey(v.plate) === key);
}
