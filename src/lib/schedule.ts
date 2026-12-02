import type { EquipmentStatus, Inspection, Shift } from '../types';
import { addDaysKey, dateKeyOfIso, diffDays, formatDateKey } from './dates';

/* ─────────────────────────────────────────────────────────────
   Inspection scheduling rules
   ─────────────────────────────────────────────────────────────
   1. Only one regular inspection per vehicle per calendar day.
   2. The next regular inspection is due exactly 7 days after the
      last *successful* inspection.
   3. Anything before that date — or a second inspection in the same
      day — is allowed only with a mandatory written reason.
   4. History is append-only: nothing is ever overwritten or removed.
   ───────────────────────────────────────────────────────────── */

export const INSPECTION_INTERVAL_DAYS = 7;

export const EQUIPMENT_KEYS = ['camera', 'gps', 'fireExtinguisher', 'lights'] as const;
export type EquipmentKey = (typeof EQUIPMENT_KEYS)[number];

export const EQUIPMENT_LABELS: Record<EquipmentKey, string> = {
  camera: 'دوربین',
  gps: 'ردیاب GPS',
  fireExtinguisher: 'کپسول آتش‌نشانی',
  lights: 'چراغ‌ها',
};

export const EQUIPMENT_ICONS: Record<EquipmentKey, string> = {
  camera: 'camera',
  gps: 'gps',
  fireExtinguisher: 'fire',
  lights: 'bulb',
};

export const EQUIPMENT_STATUS_OPTIONS: { value: EquipmentStatus; label: string; tone: string }[] = [
  { value: 'ok', label: 'سالم', tone: 'ok' },
  { value: 'faulty', label: 'معیوب', tone: 'danger' },
  { value: 'missing', label: 'نصب نشده', tone: 'warn' },
  { value: 'na', label: 'نامشخص', tone: 'neutral' },
];

export const STATUS_LABELS: Record<EquipmentStatus, string> = {
  ok: 'سالم',
  faulty: 'معیوب',
  missing: 'نصب نشده',
  na: 'نامشخص',
};

export const STATUS_TONES: Record<EquipmentStatus, 'ok' | 'danger' | 'warn' | 'neutral'> = {
  ok: 'ok',
  faulty: 'danger',
  missing: 'warn',
  na: 'neutral',
};

export const SHIFTS: { value: Shift; label: string; hours: string }[] = [
  { value: 'A', label: 'شیفت A', hours: '۰۶:۰۰ تا ۱۴:۰۰' },
  { value: 'B', label: 'شیفت B', hours: '۱۴:۰۰ تا ۲۲:۰۰' },
  { value: 'C', label: 'شیفت C', hours: '۲۲:۰۰ تا ۰۶:۰۰' },
];

export function shiftLabel(shift: Shift): string {
  return `شیفت ${shift}`;
}

export function equipmentDefects(inspection: Inspection): EquipmentKey[] {
  return EQUIPMENT_KEYS.filter((key) => {
    const status = inspection[key];
    return status === 'faulty' || status === 'missing';
  });
}

export function isSuccessfulInspection(inspection: Inspection): boolean {
  return equipmentDefects(inspection).length === 0;
}

export function sortByInspectedAtDesc(list: Inspection[]): Inspection[] {
  return [...list].sort((a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime());
}

export function inspectionsOfVehicle(inspections: Inspection[], vehicleId: string): Inspection[] {
  return sortByInspectedAtDesc(inspections.filter((i) => i.vehicleId === vehicleId));
}

export type VehicleStatus = 'never' | 'ok' | 'due' | 'overdue' | 'defective';

export interface VehicleSummary {
  lastInspection: Inspection | null;
  lastSuccessful: Inspection | null;
  nextDueDate: string | null;
  inspectedToday: boolean;
  daysUntilDue: number | null;
  defects: EquipmentKey[];
  totalInspections: number;
  lastInspectionDateKey: string | null;
  status: VehicleStatus;
  isWaiting: boolean;
}

export const VEHICLE_STATUS_META: Record<VehicleStatus, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' | 'info' }> = {
  never: { label: 'بدون بازرسی', tone: 'neutral' },
  ok: { label: 'وضعیت مطلوب', tone: 'ok' },
  due: { label: 'موعد بازرسی امروز', tone: 'info' },
  overdue: { label: 'بازرسی عقب‌افتاده', tone: 'danger' },
  defective: { label: 'تجهیزات معیوب', tone: 'warn' },
};

export function vehicleSummary(
  vehicleId: string,
  inspections: Inspection[],
  today: string,
): VehicleSummary {
  const history = inspectionsOfVehicle(inspections, vehicleId);
  const lastInspection = history[0] ?? null;
  const lastSuccessful = history.find(isSuccessfulInspection) ?? null;
  const nextDueDate = lastSuccessful
    ? addDaysKey(dateKeyOfIso(lastSuccessful.inspectedAt), INSPECTION_INTERVAL_DAYS)
    : null;
  const inspectedToday = history.some((i) => dateKeyOfIso(i.inspectedAt) === today);
  const defects = lastInspection ? equipmentDefects(lastInspection) : [];
  const daysUntilDue = nextDueDate ? diffDays(nextDueDate, today) : null;

  let status: VehicleStatus = 'ok';
  if (!lastInspection) status = 'never';
  else if (defects.length > 0) status = 'defective';
  else if (daysUntilDue !== null && daysUntilDue < 0) status = 'overdue';
  else if (daysUntilDue === 0) status = 'due';

  const isWaiting = !inspectedToday && (nextDueDate === null || (daysUntilDue ?? 0) <= 0);

  return {
    lastInspection,
    lastSuccessful,
    nextDueDate,
    inspectedToday,
    daysUntilDue,
    defects,
    totalInspections: history.length,
    lastInspectionDateKey: lastInspection ? dateKeyOfIso(lastInspection.inspectedAt) : null,
    status,
    isWaiting,
  };
}

export type EligibilityKind = 'first' | 'due' | 'early' | 'duplicate';

export interface InspectionEligibility {
  kind: EligibilityKind;
  summary: VehicleSummary;
  reasonRequired: boolean;
  canSubmitRegular: boolean;
  message: string;
  tone: 'ok' | 'info' | 'warn' | 'danger';
}

export function inspectionEligibility(
  vehicleId: string,
  inspections: Inspection[],
  nowIso: string,
): InspectionEligibility {
  const today = dateKeyOfIso(nowIso);
  const summary = vehicleSummary(vehicleId, inspections, today);
  const sameDay = inspections.some(
    (i) => i.vehicleId === vehicleId && dateKeyOfIso(i.inspectedAt) === today,
  );

  if (sameDay) {
    return {
      kind: 'duplicate',
      summary,
      reasonRequired: true,
      canSubmitRegular: false,
      tone: 'danger',
      message:
        'برای این خودرو امروز بازرسی ثبت شده است. ثبت بازرسی دوباره در یک روز، تنها به‌صورت بازرسی فوق‌العاده و با ذکر دلیل الزامی امکان‌پذیر است.',
    };
  }

  if (!summary.lastInspection) {
    return {
      kind: 'first',
      summary,
      reasonRequired: false,
      canSubmitRegular: true,
      tone: 'info',
      message: 'این خودرو تاکنون بازرسی ثبت‌شده‌ای ندارد؛ نخستین بازرسی دوره‌ای مجاز است.',
    };
  }

  if (summary.nextDueDate && diffDays(today, summary.nextDueDate) > 0) {
    return {
      kind: 'early',
      summary,
      reasonRequired: true,
      canSubmitRegular: true,
      tone: 'warn',
      message: `موعد بازرسی دوره‌ای بعدی ${formatDateKey(
        summary.nextDueDate,
      )} است. بازرسی پیش از موعد فقط با ذکر دلیل الزامی ثبت می‌شود.`,
    };
  }

  return {
    kind: 'due',
    summary,
    reasonRequired: false,
    canSubmitRegular: true,
    tone: 'ok',
    message: 'موعد بازرسی دوره‌ای این خودرو فرا رسیده است؛ ثبت بازرسی مجاز است.',
  };
}

/** The date the vehicle may be inspected again without a reason. */
export function nextPermittedDate(summary: VehicleSummary): string | null {
  return summary.nextDueDate;
}
