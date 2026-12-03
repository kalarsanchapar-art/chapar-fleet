import * as XLSX from 'xlsx';
import { isValidJalaaliDate, toGregorian } from 'jalaali-js';
import type { Plate } from '../types';
import { parseImportedPlate } from './vehicle-import';
import { toLatinDigits } from './digits';

export const VEHICLE_IMPORT_FIELDS = [
  { key: 'plate', label: 'پلاک کامل' },
  { key: 'plateLeft', label: 'دو رقم اول پلاک' },
  { key: 'plateLetter', label: 'حرف پلاک' },
  { key: 'plateRight', label: 'سه رقم پلاک' },
  { key: 'plateRegion', label: 'کد ایران' },
  { key: 'driverName', label: 'نام راننده' },
  { key: 'ownerName', label: 'مالک / شرکت' },
  { key: 'cameraAsset', label: 'شماره اموال دوربین' },
  { key: 'gpsAsset', label: 'شماره اموال ردیاب' },
  { key: 'active', label: 'وضعیت خودرو' },
  { key: 'vehicleNotes', label: 'توضیحات خودرو' },
  { key: 'inspectedAt', label: 'تاریخ و زمان بازرسی' },
  { key: 'inspectionTime', label: 'ساعت بازرسی (اختیاری)' },
  { key: 'camera', label: 'وضعیت دوربین' },
  { key: 'gps', label: 'وضعیت ردیاب در بازرسی' },
  { key: 'fireExtinguisher', label: 'وضعیت کپسول' },
  { key: 'lights', label: 'وضعیت چراغ‌ها' },
  { key: 'inspectionResult', label: 'نتیجه بازرسی' },
  { key: 'shift', label: 'شیفت بازرسی' },
  { key: 'recordingStart', label: 'تاریخ شروع ضبط' },
  { key: 'recordingStartTime', label: 'ساعت شروع ضبط' },
  { key: 'recordingEnd', label: 'تاریخ پایان ضبط' },
  { key: 'recordingEndTime', label: 'ساعت پایان ضبط' },
  { key: 'inspectorName', label: 'نام بازرس' },
  { key: 'inspectionType', label: 'نوع بازرسی' },
  { key: 'reason', label: 'دلیل بازرسی' },
  { key: 'inspectionNotes', label: 'توضیحات بازرسی' },
] as const;

export type VehicleImportField = (typeof VEHICLE_IMPORT_FIELDS)[number]['key'];
export type VehicleImportMapping = Partial<Record<VehicleImportField, number>>;

export interface VehicleImportCandidate {
  rowNumber: number;
  source?: string;
  candidateId?: string;
  plate: Plate | null;
  vehicle: {
    driverName: string;
    ownerName: string;
    cameraAsset: string;
    gpsAsset: string;
    active: boolean | null;
    notes: string;
  };
  inspection: null | {
    inspectedAt: string;
    camera: 'ok' | 'faulty' | 'missing' | 'na';
    gps: 'ok' | 'faulty' | 'missing' | 'na';
    fireExtinguisher: 'ok' | 'faulty' | 'missing' | 'na';
    lights: 'ok' | 'faulty' | 'missing' | 'na';
    result: 'passed' | 'failed' | '';
    shift: string;
    recordingStart: string;
    recordingStartTime: string;
    recordingEnd: string;
    recordingEndTime: string;
    inspectorName: string;
    type: 'regular' | 'early';
    reason: string;
    notes: string;
  };
  vehicleErrors: string[];
  inspectionErrors: string[];
  warnings: string[];
}

export interface VehicleImportPreviewRow {
  rowNumber: number;
  source?: string;
  candidateId: string;
  cameraAsset: string;
  gpsAsset: string;
  vehicleActive: boolean | null;
  vehicleNotes: string;
  inspection: VehicleImportCandidate['inspection'];
  plate: string;
  driverName: string;
  ownerName: string;
  vehicleAction: 'create' | 'reuse' | 'existing' | 'archived' | 'blocked' | 'ambiguous' | 'unknown';
  vehicleId: string;
  inspectionAction: 'create' | 'duplicate' | 'blocked' | 'none';
  inspectionAt: string;
  inspectionSummary: string;
  errors: string[];
  warnings: string[];
}

export interface VehicleImportPreview {
  importId: string;
  expiresAt: string;
  rows: VehicleImportPreviewRow[];
  summary: {
    totalRows: number;
    importableRows: number;
    newVehicles: number;
    matchedVehicles: number;
    unknownPlates: number;
    invalidDates: number;
    invalidShifts: number;
    incompleteRecordingRanges: number;
    unknownEquipment: number;
    manualReview: number;
    newInspections: number;
    duplicateInspections: number;
    blockedInspections: number;
    blockedVehicles: number;
    discrepancies: number;
  };
}

export interface VehicleImportResult {
  vehiclesCreated: number;
  inspectionsCreated: number;
  duplicateInspectionsSkipped: number;
  blockedInspectionsSkipped: number;
  blockedVehiclesSkipped: number;
  unknownVehiclesSkipped: number;
  discrepancies: number;
  importedRows: number;
}

export interface ParsedExcelSheet {
  name: string;
  rows: unknown[][];
}

export interface ParsedExcelWorkbook {
  sheetNames: string[];
  sheets: ParsedExcelSheet[];
}

const HEADER_ALIASES: Record<VehicleImportField, string[]> = {
  plate: ['پلاک استاندارد', 'پلاک', 'پلاک خودرو', 'شماره پلاک', 'شماره ثبت خودرو', 'شماره خودرو', 'plate', 'license plate', 'registration number', 'vehicle number'],
  plateLeft: ['دو رقم اول پلاک', 'قسمت اول پلاک', 'پلاک چپ', 'plate left', 'plate prefix'],
  plateLetter: ['حرف پلاک', 'حرف وسط پلاک', 'plate letter'],
  plateRight: ['سه رقم پلاک', 'قسمت دوم پلاک', 'پلاک راست', 'plate right', 'plate number'],
  plateRegion: ['کد ایران', 'کد منطقه پلاک', 'منطقه پلاک', 'ایران', 'plate region', 'region code'],
  driverName: ['نام راننده', 'نام و نام خانوادگی راننده', 'راننده', 'راننده خودرو', 'driver', 'driver name'],
  ownerName: ['مالک خودرو', 'نام مالک', 'مالک', 'شرکت مالک', 'owner', 'owner name', 'company'],
  cameraAsset: ['شماره اموال دوربین', 'کد اموال دوربین', 'شماره دوربین', 'دارایی دوربین', 'مشخصات دوربین', 'شماره اموال', 'camera asset', 'camera tag'],
  gpsAsset: ['شماره اموال ردیاب', 'کد اموال ردیاب', 'شماره ردیاب', 'gps asset', 'gps tag', 'tracker asset'],
  active: ['وضعیت خودرو', 'وضعیت فعالیت', 'فعال یا غیرفعال', 'active', 'vehicle status'],
  vehicleNotes: ['توضیحات خودرو', 'یادداشت خودرو', 'vehicle notes'],
  inspectedAt: ['تاریخ بازرسی شمسی', 'تاریخ و ساعت بازرسی', 'زمان بازرسی', 'تاریخ بازرسی', 'تاریخ انجام بازرسی', 'تاریخ بررسی', 'inspection date', 'inspection datetime', 'inspected at', 'تاریخ', 'date'],
  inspectionTime: ['ساعت بازرسی', 'inspection time'],
  camera: ['وضعیت بررسی ۱', 'وضعیت بررسی 1', 'وضعیت بررسی ١', 'وضعیت دوربین', 'نتیجه دوربین', 'camera status'],
  gps: ['وضعیت ردیاب در بازرسی', 'وضعیت gps', 'نتیجه ردیاب', 'gps status'],
  fireExtinguisher: ['وضعیت بررسی ۲', 'وضعیت بررسی 2', 'وضعیت بررسی ٢', 'وضعیت کپسول', 'کپسول آتش نشانی', 'کپسول', 'fire extinguisher', 'extinguisher status'],
  lights: ['وضعیت بررسی ۳', 'وضعیت بررسی 3', 'وضعیت بررسی ٣', 'وضعیت چراغ ها', 'وضعیت چراغ', 'چراغ ها', 'چراغ', 'lights status'],
  inspectionResult: ['نتیجه بازرسی', 'نتیجه بررسی', 'inspection result'],
  shift: ['شیفت بازرسی', 'شیفت کاری', 'شیفت', 'کیسه', 'shift'],
  recordingStart: ['تاریخ شروع بازه ضبط میلادی', 'تاریخ شروع بازه ضبط', 'شروع بازه ضبط', 'تاریخ شروع ضبط', 'تاریخ شروع', 'تاریخ و ساعت شروع ضبط', 'شروع ضبط دوربین', 'شروع ضبط', 'recording start', 'recording from', 'start date', 'start datetime'],
  recordingStartTime: ['ساعت شروع', 'زمان شروع', 'ساعت شروع ضبط', 'زمان شروع ضبط', 'start time', 'recording start time'],
  recordingEnd: ['تاریخ پایان بازه ضبط میلادی', 'تاریخ پایان بازه ضبط', 'پایان بازه ضبط', 'تاریخ پایان ضبط', 'تاریخ پایان', 'تاریخ و ساعت پایان ضبط', 'پایان ضبط دوربین', 'پایان ضبط', 'recording end', 'recording to', 'end date', 'end datetime'],
  recordingEndTime: ['ساعت پایان', 'زمان پایان', 'ساعت پایان ضبط', 'زمان پایان ضبط', 'end time', 'recording end time'],
  inspectorName: ['نام بازرس', 'بازرس خودرو', 'بازرس', 'inspector name', 'inspector'],
  inspectionType: ['نوع بازرسی', 'نوع بازدید', 'inspection type'],
  reason: ['دلیل بازرسی', 'علت بازرسی', 'دلیل فوق العاده', 'inspection reason'],
  inspectionNotes: ['توضیحات بازرسی', 'یادداشت بازرسی', 'توضیحات', 'inspection notes', 'inspection remarks'],
};

function normalizedHeader(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('fa')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/[\s\u200c_\-./()\[\]]/g, '');
}

function normalizedAlias(value: string): string {
  return normalizedHeader(value).replace(/[^\p{L}\p{N}]/gu, '');
}

export function detectVehicleImportMapping(headers: unknown[]): VehicleImportMapping {
  const mapping: VehicleImportMapping = {};
  const usedColumns = new Set<number>();
  for (const field of VEHICLE_IMPORT_FIELDS) {
    const aliases = HEADER_ALIASES[field.key].map(normalizedAlias);
    let bestIndex = -1;
    let bestScore = 0;
    headers.forEach((header, index) => {
      if (usedColumns.has(index)) return;
      const normalized = normalizedAlias(String(header ?? ''));
      if (!normalized) return;
      const score = aliases.reduce((best, alias) => {
        if (normalized === alias) return Math.max(best, 3);
        if (alias.length >= 4 && (normalized.includes(alias) || alias.includes(normalized))) return Math.max(best, 1);
        return best;
      }, 0);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    if (bestIndex >= 0) {
      mapping[field.key] = bestIndex;
      usedColumns.add(bestIndex);
    }
  }
  return mapping;
}

export function findVehicleImportHeaderRow(rows: unknown[][]): number {
  const limit = Math.min(rows.length, 30);
  let bestIndex = -1;
  let bestScore = 0;
  for (let index = 0; index < limit; index += 1) {
    const mapping = detectVehicleImportMapping(rows[index] || []);
    const keys = Object.keys(mapping);
    const hasPlate = Boolean(mapping.plate !== undefined || (mapping.plateLeft !== undefined && mapping.plateRight !== undefined && mapping.plateRegion !== undefined));
    const score = keys.length + (hasPlate ? 4 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestScore >= 2 ? bestIndex : 0;
}

export async function readVehicleWorkbook(file: File): Promise<ParsedExcelWorkbook> {
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: 'array', cellDates: true, dense: false });
  const sheets = workbook.SheetNames.map((name) => {
    const worksheet = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, raw: true, defval: '' });
    return { name, rows };
  });
  return { sheetNames: [...workbook.SheetNames], sheets };
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return String(value).trim();
}

function excelDateParts(value: unknown): { year: number; month: number; day: number; hour: number; minute: number; second: number } | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return {
      year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate(),
      hour: value.getUTCHours(), minute: value.getUTCMinutes(), second: value.getUTCSeconds(),
    };
  }
  if (typeof value === 'number' && value > 0 && value < 100000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) return { year: parsed.y, month: parsed.m, day: parsed.d, hour: parsed.H, minute: parsed.M, second: parsed.S };
  }
  return null;
}

function persianDigits(value: string): string {
  return toLatinDigits(value).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function buildDateParts(year: number, month: number, day: number, hour = 12, minute = 0, second = 0, hasTime = false) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) ||
      !Number.isInteger(hour) || !Number.isInteger(minute) || !Number.isInteger(second) ||
      hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;

  let gregorianYear = year;
  let gregorianMonth = month;
  let gregorianDay = day;
  if (year >= 1200 && year <= 1600) {
    try {
      if (!isValidJalaaliDate(year, month, day)) return null;
      const converted = toGregorian(year, month, day);
      gregorianYear = converted.gy;
      gregorianMonth = converted.gm;
      gregorianDay = converted.gd;
    } catch {
      return null;
    }
  }

  const date = new Date(gregorianYear, gregorianMonth - 1, gregorianDay, hour, minute, second, 0);
  if (date.getFullYear() !== gregorianYear || date.getMonth() + 1 !== gregorianMonth || date.getDate() !== gregorianDay) return null;
  const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { dateKey, iso: date.toISOString(), date, hasTime };
}

function parseDateCell(value: unknown): { dateKey: string; iso: string; date: Date; hasTime: boolean } | null {
  const excelParts = excelDateParts(value);
  if (excelParts) {
    const hasTime = excelParts.hour !== 0 || excelParts.minute !== 0 || excelParts.second !== 0;
    return buildDateParts(excelParts.year, excelParts.month, excelParts.day, excelParts.hour, excelParts.minute, excelParts.second, hasTime);
  }
  const text = persianDigits(cellText(value)).replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim();
  if (!text) return null;
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (isoMatch) {
    const hasTime = isoMatch[4] !== undefined;
    return buildDateParts(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]), Number(isoMatch[4] ?? 12), Number(isoMatch[5] ?? 0), Number(isoMatch[6] ?? 0), hasTime);
  }
  const dayFirst = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dayFirst) {
    const hasTime = dayFirst[4] !== undefined;
    return buildDateParts(Number(dayFirst[3]), Number(dayFirst[2]), Number(dayFirst[1]), Number(dayFirst[4] ?? 12), Number(dayFirst[5] ?? 0), Number(dayFirst[6] ?? 0), hasTime);
  }
  if (/T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(text)) {
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) {
      return buildDateParts(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate(), parsed.getHours(), parsed.getMinutes(), parsed.getSeconds(), true);
    }
  }
  return null;
}

function parseTimeCell(value: unknown): { hour: number; minute: number; second: number } | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return { hour: value.getUTCHours(), minute: value.getUTCMinutes(), second: value.getUTCSeconds() };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const seconds = Math.round((value % 1) * 86400) % 86400;
    return { hour: Math.floor(seconds / 3600), minute: Math.floor((seconds % 3600) / 60), second: seconds % 60 };
  }
  const text = persianDigits(cellText(value)).replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim();
  const match = text.match(/^(?:.*[ T])?(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const time = { hour: Number(match[1]), minute: Number(match[2]), second: Number(match[3] || 0) };
  return time.hour <= 23 && time.minute <= 59 && time.second <= 59 ? time : null;
}

function timeFromDate(date: Date): { hour: number; minute: number; second: number } {
  return { hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds() };
}

function formatTime(time: { hour: number; minute: number; second: number }): string {
  return `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}:${String(time.second).padStart(2, '0')}`;
}

export function parseVehicleImportDate(value: unknown): string {
  return parseDateCell(value)?.iso || '';
}

export function parseVehicleImportTime(value: unknown): string {
  const parsed = parseTimeCell(value);
  return parsed ? formatTime(parsed) : '';
}

function parseStatus(value: unknown): 'ok' | 'faulty' | 'missing' | 'na' {
  const text = normalizedHeader(value);
  if (!text) return 'na';
  if (['عدم تایید', 'تایید نشده', 'خیر', 'غیرفعال', 'faulty', 'broken', 'fail', 'failed', 'معیوب', 'خراب', 'نقص', 'نامناسب'].some((word) => text.includes(normalizedAlias(word)))) return 'faulty';
  if (['missing', 'مفقود', 'ندارد', 'ناموجود'].some((word) => text.includes(normalizedAlias(word)))) return 'missing';
  if (['ok', 'good', 'healthy', 'pass', 'passed', 'سالم', 'مناسب', 'تایید', 'تأیید', 'فعال', 'روشن', 'دارد', 'بله'].some((word) => text.includes(normalizedAlias(word)))) return 'ok';
  return 'na';
}

function parseInspectionResult(value: unknown): 'passed' | 'failed' | '' {
  const text = normalizedAlias(cellText(value));
  if (['دارای نقص', 'نقص دار', 'معیوب', 'failed', 'fail'].some((word) => text.includes(normalizedAlias(word)))) return 'failed';
  if (['سالم', 'بدون نقص', 'passed', 'pass'].some((word) => text.includes(normalizedAlias(word)))) return 'passed';
  return '';
}

function parseActive(value: unknown): boolean | null {
  const text = normalizedHeader(value);
  if (!text) return null;
  if (['خیر', 'no', 'false', '0', 'غیرفعال', 'inactive', 'غیر فعال'].some((word) => text.includes(normalizedAlias(word)))) return false;
  if (['بله', 'yes', 'true', '1', 'فعال', 'active'].some((word) => text.includes(normalizedAlias(word)))) return true;
  return null;
}

function parseShift(value: unknown): string {
  const text = normalizedAlias(String(value ?? '')).toUpperCase();
  return ['A', 'B', 'C'].includes(text) ? text : '';
}

function mappedCell(row: unknown[], mapping: VehicleImportMapping, key: VehicleImportField): unknown {
  const index = mapping[key];
  return index === undefined ? '' : row[index] ?? '';
}

function cleanPlateText(value: unknown): string {
  return persianDigits(cellText(value))
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseVehicleImportPlateText(value: unknown, separateRegion = ''): Plate | null {
  const normalized = cleanPlateText(value);
  if (!normalized) return null;
  const regionDigits = persianDigits(separateRegion).replace(/\D/g, '');
  const region = regionDigits.length <= 2 ? regionDigits.padStart(2, '0') : '';
  const explicit = parseImportedPlate(normalized) || (region ? parseImportedPlate(`${normalized} ایران ${region}`) : null);
  if (explicit) return explicit;

  let digits = normalized.replace(/[^\d]/g, '');
  if (typeof value === 'number' && /^\d{6}$/.test(digits)) digits = `0${digits}`;
  if (/^\d{7}$/.test(digits)) {
    return parseImportedPlate(`${digits.slice(0, 2)} ع ${digits.slice(2, 5)} ایران ${digits.slice(5, 7)}`);
  }
  if (/^\d{5}$/.test(digits) && /^\d{2}$/.test(region)) {
    return parseImportedPlate(`${digits.slice(0, 2)} ع ${digits.slice(2, 5)} ایران ${region}`);
  }
  return null;
}

export function formatVehicleImportPlate(plate: Plate | null): string {
  return plate ? `${plate.left} ${plate.letter} ${plate.right} ${plate.region}` : '';
}

function combinedPlate(row: unknown[], mapping: VehicleImportMapping): Plate | null {
  const full = mappedCell(row, mapping, 'plate');
  const regionDigits = persianDigits(cellText(mappedCell(row, mapping, 'plateRegion'))).replace(/\D/g, '');
  const region = regionDigits.length <= 2 && regionDigits ? regionDigits.padStart(2, '0') : '';
  if (full !== '' && full !== null && full !== undefined) {
    const parsed = parseVehicleImportPlateText(full, region);
    if (parsed) return parsed;
  }
  const leftDigits = persianDigits(cellText(mappedCell(row, mapping, 'plateLeft'))).replace(/\D/g, '');
  const left = leftDigits.length <= 2 && leftDigits ? leftDigits.padStart(2, '0') : '';
  const letter = cleanPlateText(mappedCell(row, mapping, 'plateLetter')) || 'ع';
  const rightDigits = persianDigits(cellText(mappedCell(row, mapping, 'plateRight'))).replace(/\D/g, '');
  const right = rightDigits.length <= 3 && rightDigits ? rightDigits.padStart(3, '0') : '';
  if (/^\d{2}$/.test(left) && /^\d{3}$/.test(right) && /^\d{2}$/.test(region)) {
    return parseImportedPlate(`${left} ${letter} ${right} ایران ${region}`);
  }
  return null;
}

export function buildVehicleImportCandidates(
  rows: unknown[][],
  headerRow: number,
  mapping: VehicleImportMapping,
): VehicleImportCandidate[] {
  if (headerRow < 0 || headerRow >= rows.length) return [];
  const output: VehicleImportCandidate[] = [];
  for (let index = headerRow + 1; index < rows.length; index += 1) {
    const row = rows[index] || [];
    if (!row.some((cell) => cellText(cell) !== '')) continue;
    const vehicleErrors: string[] = [];
    const inspectionErrors: string[] = [];
    const warnings: string[] = [];
    const plate = combinedPlate(row, mapping);
    if (!plate) vehicleErrors.push('پلاک از ستون‌های انتخاب‌شده قابل تشخیص نیست.');

    const inspectedAtCell = mappedCell(row, mapping, 'inspectedAt');
    const inspectedAt = parseDateCell(inspectedAtCell);
    const inspectionTimeCell = mappedCell(row, mapping, 'inspectionTime');
    const inspectionTime = parseTimeCell(inspectionTimeCell);
    const inspectionFields: VehicleImportField[] = [
      'inspectedAt', 'inspectionTime', 'camera', 'gps', 'fireExtinguisher', 'lights', 'inspectionResult', 'shift',
      'recordingStart', 'recordingStartTime', 'recordingEnd', 'recordingEndTime',
      'inspectorName', 'inspectionType', 'reason', 'inspectionNotes',
    ];
    const hasInspectionData = inspectionFields.some((field) => cellText(mappedCell(row, mapping, field)) !== '');
    let inspection: VehicleImportCandidate['inspection'] = null;
    if (hasInspectionData) {
      if (!inspectedAt) inspectionErrors.push('تاریخ بازرسی در این ردیف وجود ندارد یا قابل خواندن نیست.');
      if (cellText(inspectionTimeCell) && !inspectionTime) inspectionErrors.push('ساعت بازرسی معتبر نیست.');
      const inspectedDate = inspectedAt
        ? (inspectionTime
          ? buildDateParts(inspectedAt.date.getFullYear(), inspectedAt.date.getMonth() + 1, inspectedAt.date.getDate(), inspectionTime.hour, inspectionTime.minute, inspectionTime.second, true)
          : inspectedAt)
        : null;
      if (inspectedAt && inspectionTime && !inspectedDate) inspectionErrors.push('ساعت بازرسی خارج از محدوده معتبر است.');

      const recordingStartCell = mappedCell(row, mapping, 'recordingStart');
      const recordingEndCell = mappedCell(row, mapping, 'recordingEnd');
      const recordingStartDate = parseDateCell(recordingStartCell);
      const recordingEndDate = parseDateCell(recordingEndCell);
      const recordingStartTimeCell = mappedCell(row, mapping, 'recordingStartTime');
      const recordingEndTimeCell = mappedCell(row, mapping, 'recordingEndTime');
      const recordingStartTimeParsedFromCell = mapping.recordingStartTime === mapping.recordingStart
        ? (recordingStartDate?.hasTime ? parseTimeCell(recordingStartTimeCell) : null)
        : parseTimeCell(recordingStartTimeCell);
      const recordingEndTimeParsedFromCell = mapping.recordingEndTime === mapping.recordingEnd
        ? (recordingEndDate?.hasTime ? parseTimeCell(recordingEndTimeCell) : null)
        : parseTimeCell(recordingEndTimeCell);
      const recordingStartTimeParsed = recordingStartTimeParsedFromCell || (recordingStartDate?.hasTime ? timeFromDate(recordingStartDate.date) : null);
      const recordingEndTimeParsed = recordingEndTimeParsedFromCell || (recordingEndDate?.hasTime ? timeFromDate(recordingEndDate.date) : null);
      const recordingStartTime = recordingStartTimeParsed ? formatTime(recordingStartTimeParsed) : recordingStartDate ? '00:00:00' : '';
      const recordingEndTime = recordingEndTimeParsed ? formatTime(recordingEndTimeParsed) : recordingEndDate ? '23:59:59' : '';
      const recordingStart = recordingStartDate?.dateKey || '';
      const recordingEnd = recordingEndDate?.dateKey || '';
      if (cellText(recordingStartCell) && !recordingStartDate) inspectionErrors.push('تاریخ شروع ضبط معتبر نیست.');
      if (cellText(recordingEndCell) && !recordingEndDate) inspectionErrors.push('تاریخ پایان ضبط معتبر نیست.');
      if (mapping.recordingStartTime !== mapping.recordingStart && cellText(recordingStartTimeCell) && !recordingStartTimeParsedFromCell) inspectionErrors.push('ساعت شروع ضبط معتبر نیست.');
      if (mapping.recordingEndTime !== mapping.recordingEnd && cellText(recordingEndTimeCell) && !recordingEndTimeParsedFromCell) inspectionErrors.push('ساعت پایان ضبط معتبر نیست.');
      if ((recordingStartDate && !recordingStartTimeParsed) || (recordingEndDate && !recordingEndTimeParsed)) {
        warnings.push('ساعت بازه ضبط در فایل نیست؛ شروع روز ۰۰:۰۰ و پایان روز ۲۳:۵۹:۵۹ در نظر گرفته می‌شود.');
      }
      if (!recordingStart || !recordingEnd || !recordingStartTime || !recordingEndTime) {
        inspectionErrors.push('بازه ضبط باید تاریخ شروع و پایان کامل داشته باشد.');
      } else if (`${recordingStart} ${recordingStartTime}` > `${recordingEnd} ${recordingEndTime}`) {
        inspectionErrors.push('زمان شروع ضبط نمی‌تواند بعد از زمان پایان باشد.');
      }

      const shift = parseShift(mappedCell(row, mapping, 'shift'));
      if (!shift) inspectionErrors.push('شیفت بازرسی از فایل قابل تشخیص نیست؛ فقط A، B یا C پذیرفته می‌شود.');
      const cameraRaw = mappedCell(row, mapping, 'camera');
      const gpsRaw = mappedCell(row, mapping, 'gps');
      const extinguisherRaw = mappedCell(row, mapping, 'fireExtinguisher');
      const lightsRaw = mappedCell(row, mapping, 'lights');
      const statuses = [cameraRaw, gpsRaw, extinguisherRaw, lightsRaw].map(parseStatus);
      if (statuses.includes('na')) {
        warnings.push('وضعیت یک یا چند تجهیز خالی یا نامشخص است؛ مقدار «نامشخص» ثبت می‌شود.');
      }
      const typeText = normalizedHeader(mappedCell(row, mapping, 'inspectionType'));
      inspection = {
        inspectedAt: inspectedDate?.iso || '',
        camera: parseStatus(cameraRaw),
        gps: parseStatus(gpsRaw),
        fireExtinguisher: parseStatus(extinguisherRaw),
        lights: parseStatus(lightsRaw),
        result: parseInspectionResult(mappedCell(row, mapping, 'inspectionResult')),
        shift,
        recordingStart,
        recordingStartTime,
        recordingEnd,
        recordingEndTime,
        inspectorName: cellText(mappedCell(row, mapping, 'inspectorName')).slice(0, 160),
        type: typeText.includes('فوق') || typeText.includes('early') ? 'early' : 'regular',
        reason: cellText(mappedCell(row, mapping, 'reason')).slice(0, 2000),
        notes: cellText(mappedCell(row, mapping, 'inspectionNotes')).slice(0, 5000),
      };
    }

    output.push({
      rowNumber: index + 1,
      candidateId: `row:${index + 1}`,
      plate,
      vehicle: {
        driverName: cellText(mappedCell(row, mapping, 'driverName')).slice(0, 160),
        ownerName: cellText(mappedCell(row, mapping, 'ownerName')).slice(0, 160),
        cameraAsset: cellText(mappedCell(row, mapping, 'cameraAsset')).slice(0, 64),
        gpsAsset: cellText(mappedCell(row, mapping, 'gpsAsset')).slice(0, 64),
        active: parseActive(mappedCell(row, mapping, 'active')),
        notes: cellText(mappedCell(row, mapping, 'vehicleNotes')).slice(0, 2000),
      },
      inspection,
      vehicleErrors,
      inspectionErrors,
      warnings,
    });
  }
  return output;
}



export type VehicleImportClarificationField = 'plate' | 'inspectedAt';
export type VehicleImportClarifications = Record<string, Partial<Record<VehicleImportClarificationField, number>>>;

export interface VehicleImportAmbiguity {
  id: string;
  sheetName: string;
  field: VehicleImportClarificationField;
  message: string;
  options: Array<{ column: number; label: string }>;
}

export interface VehicleImportSheetAnalysis {
  name: string;
  headerRow: number | null;
  role: 'vehicles' | 'inspections' | 'combined' | 'ignored';
  dataRows: number;
  candidateRows: number;
  inspectionDates: number;
  detectedFields: string[];
}

export interface VehicleImportAnalysis {
  candidates: VehicleImportCandidate[];
  sheets: VehicleImportSheetAnalysis[];
  ambiguities: VehicleImportAmbiguity[];
}

function headerFieldScore(header: unknown, field: VehicleImportField): number {
  const value = normalizedAlias(String(header ?? ''));
  if (!value) return 0;
  if (field === 'plate' && ['plateleft', 'plateprefix', 'plateletter', 'platenumber', 'plateright', 'plateregion'].some((part) => value.includes(part))) return 0;
  return HEADER_ALIASES[field].reduce((best, aliasText) => {
    const alias = normalizedAlias(aliasText);
    if (!alias) return best;
    if (field === 'inspectionNotes' && alias === normalizedAlias('توضیحات')) {
      return value === alias ? Math.max(best, 4) : best;
    }
    if (field === 'inspectedAt' && (alias === 'date' || alias === 'تاریخ')) {
      return value === alias || new RegExp(`^${alias}\\d+$`).test(value) ? Math.max(best, 3) : best;
    }
    if (value === alias) return Math.max(best, 4);
    if (alias.length >= 4 && value.includes(alias)) return Math.max(best, 3);
    if (value.length >= 5 && alias.includes(value)) return Math.max(best, 1);
    return best;
  }, 0);
}

function matchingColumns(headers: unknown[], field: VehicleImportField): Array<{ column: number; score: number }> {
  return headers.map((header, column) => ({ column, score: headerFieldScore(header, field) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.column - right.column);
}

function headerRowScore(rows: unknown[][], index: number): number {
  const headers = rows[index] || [];
  let recognized = 0;
  for (const field of VEHICLE_IMPORT_FIELDS) {
    if (matchingColumns(headers, field.key).length) recognized += 1;
  }
  const hasFullPlate = matchingColumns(headers, 'plate').length > 0;
  const hasSplitPlate = ['plateLeft', 'plateRight', 'plateRegion']
    .every((field) => matchingColumns(headers, field as VehicleImportField).length > 0);
  return recognized + (hasFullPlate || hasSplitPlate ? 8 : 0);
}

function bestColumn(headers: unknown[], field: VehicleImportField): number | undefined {
  return matchingColumns(headers, field)[0]?.column;
}

function plateColumn(headers: unknown[], clarification?: number): number | undefined {
  if (clarification !== undefined) return clarification;
  const matches = matchingColumns(headers, 'plate');
  if (matches.length) return matches[0].column;
  const split = ['plateLeft', 'plateRight', 'plateRegion'] as const;
  if (split.every((field) => matchingColumns(headers, field).length)) return undefined;
  return undefined;
}

function groupNumber(header: unknown): string {
  const matches = String(header ?? '').match(/\d+/g);
  return matches?.[matches.length - 1] || '';
}

function mappingForDateGroup(
  headers: unknown[],
  dateColumn: number | undefined,
  dateColumns: number[],
  clarification?: number,
): VehicleImportMapping {
  const mapping: VehicleImportMapping = {};
  for (const field of VEHICLE_IMPORT_FIELDS) {
    if (field.key === 'inspectedAt') continue;
    if (field.key === 'plate') {
      const column = plateColumn(headers, clarification);
      if (column !== undefined) mapping.plate = column;
      else {
        const split = ['plateLeft', 'plateLetter', 'plateRight', 'plateRegion'] as const;
        split.forEach((part) => {
          const match = bestColumn(headers, part);
          if (match !== undefined) mapping[part] = match;
        });
      }
      continue;
    }
    const matches = matchingColumns(headers, field.key);
    if (!matches.length) continue;
    if (dateColumn !== undefined && dateColumns.length > 1 && matches.length > 1) {
      const dateSuffix = groupNumber(headers[dateColumn]);
      const suffixMatches = dateSuffix
        ? matches.filter((item) => groupNumber(headers[item.column]) === dateSuffix)
        : [];
      const commonMatches = matches.filter((item) => !groupNumber(headers[item.column]));
      if (suffixMatches.length) {
        mapping[field.key] = suffixMatches[0].column;
      } else if (commonMatches.length === 1) {
        mapping[field.key] = commonMatches[0].column;
      } else if (matches.length > 1) {
        mapping[field.key] = matches.reduce((nearest, item) =>
          Math.abs(item.column - dateColumn) < Math.abs(nearest.column - dateColumn) ? item : nearest,
        ).column;
      } else {
        mapping[field.key] = matches[0].column;
      }
    } else {
      mapping[field.key] = matches[0].column;
    }
  }
  if (dateColumn !== undefined) mapping.inspectedAt = dateColumn;
  return mapping;
}

function plateKeyForImport(plate: Plate | null): string {
  return plate ? `${plate.left}|${plate.letter}|${plate.right}|${plate.region}` : '';
}

function hasInspectionEvidence(headers: unknown[]): boolean {
  return (['inspectionTime', 'camera', 'gps', 'fireExtinguisher', 'lights', 'inspectionResult', 'shift',
    'recordingStart', 'recordingStartTime', 'recordingEnd', 'recordingEndTime',
    'inspectorName', 'inspectionType', 'reason', 'inspectionNotes'] as VehicleImportField[])
    .some((field) => matchingColumns(headers, field).length > 0);
}

export function analyzeVehicleWorkbook(
  workbook: ParsedExcelWorkbook,
  clarifications: VehicleImportClarifications = {},
): VehicleImportAnalysis {
  const candidates: VehicleImportCandidate[] = [];
  const sheets: VehicleImportSheetAnalysis[] = [];
  const ambiguities: VehicleImportAmbiguity[] = [];

  for (const sheet of workbook.sheets) {
    if (!sheet.rows.length) {
      sheets.push({ name: sheet.name, headerRow: null, role: 'ignored', dataRows: 0, candidateRows: 0, inspectionDates: 0, detectedFields: [] });
      continue;
    }
    const limit = Math.min(sheet.rows.length, 50);
    let headerRow = 0;
    let score = 0;
    for (let index = 0; index < limit; index += 1) {
      const nextScore = headerRowScore(sheet.rows, index);
      if (nextScore > score) {
        score = nextScore;
        headerRow = index;
      }
    }
    const headers = sheet.rows[headerRow] || [];
    const sheetClarifications = clarifications[sheet.name] || {};
    const plateMatches = matchingColumns(headers, 'plate');
    const splitPlate = (['plateLeft', 'plateRight', 'plateRegion'] as const)
      .every((field) => matchingColumns(headers, field).length > 0);
    const hasVehicleFields = (['driverName', 'ownerName', 'cameraAsset', 'gpsAsset', 'active', 'vehicleNotes'] as VehicleImportField[])
      .some((field) => matchingColumns(headers, field).length > 0);
    const inspectionEvidencePresent = hasInspectionEvidence(headers);
    const rawDateMatches = matchingColumns(headers, 'inspectedAt');
    const dateMatches = rawDateMatches.filter((item) => {
      const value = normalizedAlias(String(headers[item.column] ?? ''));
      const isGenericDate = /^(date|تاریخ)\d*$/.test(value);
      return !isGenericDate || inspectionEvidencePresent || !hasVehicleFields;
    });
    const inspectionColumnsPresent = inspectionEvidencePresent || dateMatches.length > 0;
    const relevant = plateMatches.length > 0 || splitPlate || hasVehicleFields || inspectionColumnsPresent;
    if (!relevant || score === 0) {
      sheets.push({ name: sheet.name, headerRow: null, role: 'ignored', dataRows: 0, candidateRows: 0, inspectionDates: 0, detectedFields: [] });
      continue;
    }

    const dateColumns = dateMatches.map((item) => item.column).sort((left, right) => left - right);
    const selectedPlate = plateColumn(headers, sheetClarifications.plate);
    const hasPlate = selectedPlate !== undefined || splitPlate;
    const bestPlateScore = plateMatches[0]?.score || 0;
    const ambiguousPlateMatch = sheetClarifications.plate === undefined &&
      plateMatches.filter((item) => item.score === bestPlateScore).length > 1;
    if (!hasPlate || ambiguousPlateMatch) {
      ambiguities.push({
        id: `${sheet.name}:plate`,
        sheetName: sheet.name,
        field: 'plate',
        message: ambiguousPlateMatch
          ? 'چند ستون محتمل برای پلاک پیدا شد. ستون حاوی پلاک کامل را انتخاب کنید.'
          : 'ستون پلاک کامل در این برگه خودکار تشخیص داده نشد. فقط ستون حاوی پلاک کامل را مشخص کنید.',
        options: headers.map((value, column) => ({ column, label: `${column + 1}. ${cellText(value) || `ستون ${column + 1}`}` })),
      });
    }

    const selectedDate = sheetClarifications.inspectedAt;
    const effectiveDateColumns = selectedDate === undefined ? dateColumns : [selectedDate];
    if (inspectionColumnsPresent && effectiveDateColumns.length === 0) {
      ambiguities.push({
        id: `${sheet.name}:inspectedAt`,
        sheetName: sheet.name,
        field: 'inspectedAt',
        message: 'ستون‌های بازرسی پیدا شدند، اما تاریخ بازرسی مشخص نیست. فقط ستون تاریخ انجام بازرسی را انتخاب کنید.',
        options: headers.map((value, column) => ({ column, label: `${column + 1}. ${cellText(value) || `ستون ${column + 1}`}` })),
      });
    }

    const dataRows = sheet.rows.slice(headerRow + 1).filter((row) => row.some((cell) => cellText(cell) !== '')).length;
    const beforeCount = candidates.length;
    let sheetInspectionCount = 0;
    const dateGroups = effectiveDateColumns.length ? effectiveDateColumns : [undefined];
    for (let rowIndex = headerRow + 1; rowIndex < sheet.rows.length; rowIndex += 1) {
      const row = sheet.rows[rowIndex] || [];
      if (!row.some((cell) => cellText(cell) !== '')) continue;
      const populatedDates = effectiveDateColumns.filter((column) => cellText(row[column]) !== '');
      const columnsToProcess = effectiveDateColumns.length > 1
        ? (populatedDates.length ? populatedDates : (inspectionColumnsPresent ? [effectiveDateColumns[0]] : [undefined]))
        : dateGroups;
      for (const dateColumn of columnsToProcess) {
        const mapping = mappingForDateGroup(headers, dateColumn, effectiveDateColumns, sheetClarifications.plate);
        const parsed = buildVehicleImportCandidates([headers, row], 0, mapping)[0];
        if (!parsed) continue;
        parsed.rowNumber = rowIndex + 1;
        parsed.candidateId = `${sheet.name}:${rowIndex + 1}:${dateColumn ?? 'row'}`;
        parsed.source = `${sheet.name} — ردیف ${rowIndex + 1}`;
        if (parsed.inspection?.inspectedAt) sheetInspectionCount += 1;
        candidates.push(parsed);
      }
    }

    const role = hasVehicleFields && inspectionColumnsPresent
      ? 'combined'
      : inspectionColumnsPresent ? 'inspections' : 'vehicles';
    const detectedFields = VEHICLE_IMPORT_FIELDS
      .filter((field) => field.key === 'inspectedAt'
        ? dateColumns.length > 0
        : matchingColumns(headers, field.key).length > 0)
      .map((field) => field.label);
    sheets.push({
      name: sheet.name,
      headerRow,
      role,
      dataRows,
      candidateRows: candidates.length - beforeCount,
      inspectionDates: sheetInspectionCount,
      detectedFields,
    });
  }

  const vehicleValuesByPlate = new Map<string, VehicleImportCandidate['vehicle']>();
  for (const candidate of candidates) {
    const key = plateKeyForImport(candidate.plate);
    if (!key) continue;
    const aggregate = vehicleValuesByPlate.get(key) || {
      driverName: '', ownerName: '', cameraAsset: '', gpsAsset: '', active: null, notes: '',
    };
    for (const field of ['driverName', 'ownerName', 'cameraAsset', 'gpsAsset', 'notes'] as const) {
      if (!aggregate[field] && candidate.vehicle[field]) aggregate[field] = candidate.vehicle[field];
    }
    if (aggregate.active === null && candidate.vehicle.active !== null) aggregate.active = candidate.vehicle.active;
    vehicleValuesByPlate.set(key, aggregate);
  }
  for (const candidate of candidates) {
    const aggregate = vehicleValuesByPlate.get(plateKeyForImport(candidate.plate));
    if (!aggregate) continue;
    for (const field of ['driverName', 'ownerName', 'cameraAsset', 'gpsAsset', 'notes'] as const) {
      if (!candidate.vehicle[field]) candidate.vehicle[field] = aggregate[field];
    }
    if (candidate.vehicle.active === null) candidate.vehicle.active = aggregate.active;
  }

  return { candidates, sheets, ambiguities };
}
