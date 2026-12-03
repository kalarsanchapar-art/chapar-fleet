import crypto from 'node:crypto';
import { query, withTransaction } from './db.mjs';
import { dateKeyInTehran, eligibility, inspectionResult } from './rules.mjs';

const MAX_IMPORT_ROWS = 1000;
const PREVIEW_TTL_MS = 15 * 60 * 1000;
const STATUS_VALUES = new Set(['ok', 'faulty', 'missing', 'na']);
const SHIFT_VALUES = new Set(['A', 'B', 'C']);
const previewBatches = new Map();

const VEHICLE_LABELS = {
  driverName: 'نام راننده',
  ownerName: 'مالک',
  cameraAsset: 'شماره اموال دوربین',
  gpsAsset: 'شماره اموال ردیاب',
  active: 'وضعیت خودرو',
  notes: 'توضیحات خودرو',
};

function cleanText(value, max = 500) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function listText(value, max = 12) {
  return Array.isArray(value) ? value.slice(0, max).map((item) => cleanText(item, 240)).filter(Boolean) : [];
}

function latinDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function normalizePlate(value) {
  if (!value || typeof value !== 'object') return null;
  const plate = {
    left: latinDigits(value.left).replace(/\D/g, '').padStart(2, '0'),
    letter: cleanText(value.letter, 4).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک'),
    right: latinDigits(value.right).replace(/\D/g, '').padStart(3, '0'),
    region: latinDigits(value.region).replace(/\D/g, '').padStart(2, '0'),
  };
  if (!/^\d{2}$/.test(plate.left) || !/^\p{L}{1,4}$/u.test(plate.letter) ||
      !/^\d{3}$/.test(plate.right) || !/^\d{2}$/.test(plate.region)) return null;
  return plate;
}

function validDateKey(value) {
  const text = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const date = new Date(`${text}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : '';
}

function validTimeKey(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const match = text.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59 || Number(match[3] || 0) > 59) return '';
  return `${match[1]}:${match[2]}:${match[3] || '00'}`;
}

function validIsoDateTime(value) {
  const date = new Date(String(value || ''));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function normalizeCandidate(input, index, { requireRecordingTimes = false } = {}) {
  const rowNumber = Math.max(1, Number.parseInt(String(input?.rowNumber || index + 2), 10) || index + 2);
  const source = cleanText(input?.source, 180);
  const candidateId = cleanText(input?.candidateId, 180) || `row:${rowNumber}`;
  const plate = normalizePlate(input?.plate);
  const vehicleInput = input?.vehicle && typeof input.vehicle === 'object' ? input.vehicle : {};
  const vehicle = {
    driverName: cleanText(vehicleInput.driverName, 160),
    ownerName: cleanText(vehicleInput.ownerName, 160),
    cameraAsset: cleanText(vehicleInput.cameraAsset, 64),
    gpsAsset: cleanText(vehicleInput.gpsAsset, 64),
    active: typeof vehicleInput.active === 'boolean' ? vehicleInput.active : null,
    notes: cleanText(vehicleInput.notes, 2000),
  };
  const vehicleErrors = listText(input?.vehicleErrors);
  const warnings = listText(input?.warnings);
  if (!plate) vehicleErrors.push('پلاک معتبر یا کامل نیست.');

  let inspection = null;
  const inspectionErrors = listText(input?.inspectionErrors);
  if (input?.inspection && typeof input.inspection === 'object') {
    const source = input.inspection;
    const inspectedAt = validIsoDateTime(source.inspectedAt);
    const recordingStart = validDateKey(source.recordingStart);
    const recordingStartTime = validTimeKey(source.recordingStartTime);
    const recordingEnd = validDateKey(source.recordingEnd);
    const recordingEndTime = validTimeKey(source.recordingEndTime);
    const shift = cleanText(source.shift, 8).toUpperCase();
    const inspectionStatus = (key) => {
      const status = cleanText(source[key], 16).toLowerCase();
      return STATUS_VALUES.has(status) ? status : '';
    };
    const statuses = {
      camera: inspectionStatus('camera'),
      gps: inspectionStatus('gps') || 'na',
      fireExtinguisher: inspectionStatus('fireExtinguisher'),
      lights: inspectionStatus('lights'),
    };
    const resultValue = cleanText(source.result, 16).toLowerCase();
    const result = ['passed', 'failed'].includes(resultValue) ? resultValue : '';
    if (!inspectedAt) inspectionErrors.push('تاریخ و ساعت بازرسی معتبر نیست.');
    if (inspectedAt && new Date(inspectedAt).getTime() > Date.now() + 5 * 60 * 1000) {
      inspectionErrors.push('تاریخ بازرسی نمی‌تواند در آینده باشد.');
    }
    if (!SHIFT_VALUES.has(shift)) inspectionErrors.push('شیفت بازرسی باید A، B یا C باشد.');
    if (!statuses.camera || !statuses.fireExtinguisher || !statuses.lights) {
      inspectionErrors.push('وضعیت دوربین، کپسول و چراغ‌ها معتبر نیست.');
    }
    if ((source.recordingStartTime && !recordingStartTime) || (source.recordingEndTime && !recordingEndTime)) {
      inspectionErrors.push('ساعت شروع یا پایان ضبط معتبر نیست.');
    }
    if (!recordingStart || !recordingEnd || recordingStart > recordingEnd ||
        (recordingStart === recordingEnd && recordingStartTime && recordingEndTime && recordingStartTime > recordingEndTime)) {
      inspectionErrors.push('بازه شروع و پایان ضبط معتبر و کامل نیست.');
    }
    if (requireRecordingTimes && (!recordingStartTime || !recordingEndTime)) {
      inspectionErrors.push('برای این درون‌ریزی، ساعت شروع و پایان ضبط هر دو الزامی است.');
    }
    inspection = {
      inspectedAt,
      camera: statuses.camera || 'na',
      gps: statuses.gps,
      fireExtinguisher: statuses.fireExtinguisher || 'na',
      lights: statuses.lights || 'na',
      result,
      shift,
      recordingStart,
      recordingStartTime,
      recordingEnd,
      recordingEndTime,
      inspectorName: cleanText(source.inspectorName, 160),
      type: source.type === 'early' ? 'early' : 'regular',
      reason: cleanText(source.reason, 2000),
      notes: cleanText(source.notes, 5000),
    };
  }

  return { rowNumber, source, candidateId, plate, vehicle, inspection, vehicleErrors, inspectionErrors, warnings };
}

function plateKey(plate) {
  return `${plate.left}|${plate.letter}|${plate.right}|${plate.region}`;
}

function plateDisplay(plate) {
  return `${plate.left} ${plate.letter} ${plate.right} — ایران ${plate.region}`;
}

function sqlDateTime(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('تاریخ واردشده معتبر نیست.');
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function isoDateTime(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  const iso = text.includes('T') ? text : text.replace(' ', 'T');
  return iso.endsWith('Z') ? iso : `${iso}Z`;
}

function inspectionFingerprint(vehicleId, inspection) {
  const inspectedAt = validIsoDateTime(inspection.inspectedAt || inspection.inspected_at);
  const stamp = inspectedAt ? inspectedAt.slice(0, 19) : '';
  return [
    vehicleId,
    stamp,
    inspection.shift || '',
    inspection.camera || '',
    inspection.gps || '',
    inspection.fireExtinguisher || inspection.fire_extinguisher || '',
    inspection.lights || '',
    inspection.result || '',
    String(inspection.recordingStart || inspection.recording_start || '').slice(0, 10),
    String(inspection.recordingStartTime || inspection.recording_start_time || '').slice(0, 8),
    String(inspection.recordingEnd || inspection.recording_end || '').slice(0, 10),
    String(inspection.recordingEndTime || inspection.recording_end_time || '').slice(0, 8),
  ].join('|');
}

export { inspectionFingerprint, normalizeCandidate, normalizePlate };

async function loadVehicles(executor, candidates, lock = false) {
  const plates = new Map();
  for (const candidate of candidates) if (candidate.plate) plates.set(plateKey(candidate.plate), candidate.plate);
  if (plates.size === 0) return [];
  const clauses = [];
  const params = [];
  for (const plate of plates.values()) {
    clauses.push('(plate_left = ? AND plate_letter = ? AND plate_right = ? AND plate_region = ?)');
    params.push(plate.left, plate.letter, plate.right, plate.region);
  }
  return executor.query(`SELECT * FROM vehicles WHERE ${clauses.join(' OR ')}${lock ? ' FOR UPDATE' : ''}`, params);
}

async function loadInspections(executor, vehicleIds, lock = false) {
  const uniqueIds = [...new Set(vehicleIds)];
  const rows = [];
  for (let offset = 0; offset < uniqueIds.length; offset += 300) {
    const chunk = uniqueIds.slice(offset, offset + 300);
    const placeholders = chunk.map(() => '?').join(',');
    rows.push(...await executor.query(
      `SELECT * FROM inspections WHERE vehicle_id IN (${placeholders})${lock ? ' FOR UPDATE' : ''}`,
      chunk,
    ));
  }
  return rows;
}

function comparable(value) {
  return cleanText(value, 500).toLocaleLowerCase('fa').replace(/\s+/g, ' ');
}

function databaseVehicleValue(row, key) {
  const columns = {
    driverName: 'driver_name',
    ownerName: 'owner_name',
    cameraAsset: 'camera_asset',
    gpsAsset: 'gps_asset',
    notes: 'notes',
  };
  return key === 'active' ? Boolean(row.active) : String(row[columns[key]] || '');
}

export function createImportPlan(candidates, dbVehicles, dbInspections, plannedVehicleIds, actor, { existingVehiclesOnly = false } = {}) {
  const vehiclesByPlate = new Map();
  for (const vehicle of dbVehicles) {
    const key = plateKey({ left: vehicle.plate_left, letter: vehicle.plate_letter, right: vehicle.plate_right, region: vehicle.plate_region });
    const list = vehiclesByPlate.get(key) || [];
    list.push(vehicle);
    vehiclesByPlate.set(key, list);
  }

  const groups = new Map();
  for (const candidate of candidates) {
    if (!candidate.plate) continue;
    const key = plateKey(candidate.plate);
    const list = groups.get(key) || [];
    list.push(candidate);
    groups.set(key, list);
  }

  const groupPlans = new Map();
  const vehicleCreates = [];
  let matchedVehicles = 0;
  for (const [key, rows] of groups) {
    const matches = vehiclesByPlate.get(key) || [];
    const vehicleValues = {};
    const groupWarnings = [];
    for (const field of Object.keys(VEHICLE_LABELS)) {
      const values = rows.map((row) => row.vehicle[field]).filter((value) => value !== null && value !== undefined && String(value).trim() !== '');
      const unique = [...new Map(values.map((value) => [String(value).toLocaleLowerCase('fa').trim(), value])).values()];
      if (unique.length > 1) {
        const examples = unique.slice(0, 3).map((value) => field === 'active'
          ? (value ? 'فعال' : 'غیرفعال')
          : cleanText(value, 80) || 'خالی').join(' / ');
        groupWarnings.push(`در فایل برای «${VEHICLE_LABELS[field]}» چند مقدار متفاوت دیده شد (${examples})؛ این مغایرت نیاز به بررسی دارد.`);
      }
      if (unique.length) vehicleValues[field] = unique[0];
    }
    vehicleValues.notes = rows.find((row) => row.vehicle.notes)?.vehicle.notes || '';
    if (matches.length > 1) {
      groupPlans.set(key, { action: 'ambiguous', matches, vehicleValues, groupWarnings: [...groupWarnings, 'چند خودرو با این پلاک در دیتابیس وجود دارد؛ این گروه ثبت نمی‌شود.'] });
      continue;
    }
    if (matches.length === 1) {
      const existing = matches[0];
      matchedVehicles += 1;
      const conflicts = [];
      for (const field of Object.keys(VEHICLE_LABELS)) {
        const incoming = vehicleValues[field];
        const current = databaseVehicleValue(existing, field);
        if (incoming !== null && incoming !== undefined && String(incoming).trim() !== '' &&
            (field === 'active' ? Boolean(incoming) !== Boolean(current) : comparable(incoming) !== comparable(current))) {
          const incomingLabel = field === 'active' ? (incoming ? 'فعال' : 'غیرفعال') : cleanText(incoming, 80) || 'خالی';
          const currentLabel = field === 'active' ? (current ? 'فعال' : 'غیرفعال') : cleanText(current, 80) || 'خالی';
          conflicts.push(`${VEHICLE_LABELS[field]}: مقدار فایل «${incomingLabel}» با سابقه فعلی «${currentLabel}» متفاوت است؛ مقدار فعلی حفظ می‌شود.`);
        }
      }
      groupPlans.set(key, {
        action: existing.archived_at ? 'archived' : 'existing',
        vehicleId: existing.id,
        existing,
        vehicleValues,
        groupWarnings: [...groupWarnings, ...conflicts],
      });
      continue;
    }
    if (existingVehiclesOnly) {
      groupPlans.set(key, {
        action: 'unknown',
        vehicleId: '',
        vehicleValues,
        groupWarnings: [...groupWarnings, 'خودرویی با این چهار جزء دقیق پلاک در ناوگان موجود پیدا نشد؛ خودرو به‌صورت خودکار ساخته نمی‌شود.'],
      });
      continue;
    }

    if (!String(vehicleValues.ownerName || '').trim() && String(vehicleValues.driverName || '').trim()) {
      vehicleValues.ownerName = vehicleValues.driverName;
      groupWarnings.push('ستون مالک در فایل نیست؛ نام راننده به‌عنوان مالک ثبت می‌شود.');
    }
    const missing = ['driverName', 'ownerName', 'cameraAsset'].filter((field) => !String(vehicleValues[field] || '').trim());
    const conflictingValues = groupWarnings.some((warning) => warning.startsWith('در فایل برای'));
    const vehicleId = plannedVehicleIds.get(key) || crypto.randomUUID();
    plannedVehicleIds.set(key, vehicleId);
    if (vehicleValues.active === null || vehicleValues.active === undefined) {
      vehicleValues.active = true;
      groupWarnings.push('وضعیت خودرو در فایل نیست؛ خودرو در صورت تأیید به‌صورت فعال ثبت می‌شود.');
    }
    if (missing.length || conflictingValues) {
      groupPlans.set(key, {
        action: 'blocked',
        vehicleId: '',
        vehicleValues,
        groupWarnings: [
          ...groupWarnings,
          ...(missing.length ? [`برای خودروی جدید این ستون‌ها لازم‌اند: ${missing.map((field) => VEHICLE_LABELS[field]).join('، ')}.`] : []),
          ...(conflictingValues ? ['خودروی جدید به علت مغایرت مشخصات در ردیف‌های فایل ثبت نمی‌شود.'] : []),
        ],
      });
    } else {
      groupPlans.set(key, { action: 'create', vehicleId, vehicleValues, groupWarnings });
      vehicleCreates.push({ plate: rows[0].plate, vehicleId, values: vehicleValues, rowNumber: rows[0].rowNumber, key });
    }
  }

  const existingVehicleById = new Map(dbVehicles.map((vehicle) => [vehicle.id, vehicle]));
  const allFingerprints = new Set();
  const activeHistory = new Map();
  for (const row of dbInspections) {
    allFingerprints.add(inspectionFingerprint(row.vehicle_id, row));
    if (!row.deleted_at) {
      const list = activeHistory.get(row.vehicle_id) || [];
      list.push({
        inspectedAt: isoDateTime(row.inspected_at),
        camera: row.camera,
        gps: row.gps,
        fireExtinguisher: row.fire_extinguisher,
        lights: row.lights,
      });
      activeHistory.set(row.vehicle_id, list);
    }
  }

  const plannedInspections = [];
  const publicRows = [];
  const batchFingerprints = new Set();
  let duplicateInspections = 0;
  let blockedInspections = 0;
  let discrepancyRows = 0;

  for (const candidate of candidates) {
    const errors = [...candidate.vehicleErrors];
    const warnings = [...candidate.warnings];
    let group = candidate.plate ? groupPlans.get(plateKey(candidate.plate)) : null;
    let vehicleAction = 'blocked';
    let vehicleId = '';
    if (!candidate.plate) {
      if (!errors.length) errors.push('پلاک خودرو قابل تشخیص نیست.');
    } else if (!group) {
      errors.push('تطبیق پلاک خودرو انجام نشد.');
    } else {
      vehicleAction = group.action === 'create'
        ? (groupPlans.get(plateKey(candidate.plate)).firstCreateRow === undefined ? 'create' : 'reuse')
        : group.action;
      if (group.action === 'create') {
        if (groupPlans.get(plateKey(candidate.plate)).firstCreateRow === undefined) group.firstCreateRow = candidate.rowNumber;
        else vehicleAction = 'reuse';
      }
      vehicleId = group.vehicleId || '';
      warnings.push(...group.groupWarnings);
      if (group.action === 'blocked') errors.push(...group.groupWarnings.filter((item) => item.startsWith('برای خودروی جدید') || item.startsWith('خودروی جدید به علت')));
      if (group.action === 'ambiguous') errors.push('پلاک با چند خودرو در دیتابیس تطبیق دارد.');
      if (group.action === 'unknown') errors.push('پلاک دقیقاً با خودروی موجودی تطبیق ندارد؛ خودرو ساخته نمی‌شود.');
    }

    let inspectionAction = candidate.inspection ? 'blocked' : 'none';
    let inspectionSummary = '';
    if (candidate.inspection) {
      const inspectionErrors = [...candidate.inspectionErrors];
      if (!vehicleId || ['blocked', 'ambiguous', 'unknown'].includes(group?.action)) inspectionErrors.push('بازرسی به خودروی معتبر قابل اتصال نیست.');
      const inspection = candidate.inspection;
      if (inspection.inspectedAt && inspection.inspectedAt > new Date().toISOString()) inspectionErrors.push('تاریخ بازرسی در آینده قرار دارد.');
      if (!inspection.inspectedAt || !SHIFT_VALUES.has(inspection.shift) || !inspection.recordingStart || !inspection.recordingEnd ||
          inspection.recordingStart > inspection.recordingEnd ||
          (inspection.recordingStart === inspection.recordingEnd && inspection.recordingStartTime && inspection.recordingEndTime && inspection.recordingStartTime > inspection.recordingEndTime) ||
          !STATUS_VALUES.has(inspection.camera) || !STATUS_VALUES.has(inspection.fireExtinguisher) || !STATUS_VALUES.has(inspection.lights)) {
        if (!inspectionErrors.length) inspectionErrors.push('اطلاعات ضروری بازرسی کامل نیست.');
      }
      if (inspectionErrors.length === 0) {
        const fingerprint = inspectionFingerprint(vehicleId, inspection);
        if (allFingerprints.has(fingerprint) || batchFingerprints.has(fingerprint)) {
          inspectionAction = 'duplicate';
          duplicateInspections += 1;
          warnings.push('این بازرسی با سابقه موجود یا ردیف دیگری از فایل تکراری است؛ دوباره ثبت نمی‌شود.');
        } else {
          const history = activeHistory.get(vehicleId) || [];
          const eligibilityResult = eligibility(history, inspection.inspectedAt);
          const sameDay = history.some((item) => dateKeyInTehran(item.inspectedAt) === dateKeyInTehran(inspection.inspectedAt));
          const requiresReason = eligibilityResult.reasonRequired || sameDay || inspection.type === 'early';
          const reason = inspection.reason || (requiresReason ? 'درون‌ریزی سابقه از فایل اکسل؛ بازرسی جداگانه با تأیید مدیر اصلی.' : '');
          if (requiresReason && !inspection.reason) warnings.push('سابقه هم‌روز یا پیش از موعد است؛ دلیل شفاف در رکورد درج می‌شود.');
          if (sameDay) warnings.push('برای این خودرو سابقه‌ای در همان روز وجود دارد؛ این بازرسی به‌عنوان سابقه مستقل افزوده می‌شود.');
          const vehicleRow = group?.existing || existingVehicleById.get(vehicleId) || null;
          const vehicleValues = group?.vehicleValues || {};
          const plate = candidate.plate;
          const inspectionRecord = {
            id: crypto.randomUUID(),
            vehicleId,
            plateSnapshot: vehicleRow
              ? `${vehicleRow.plate_left} ${vehicleRow.plate_letter} ${vehicleRow.plate_right} — ایران ${vehicleRow.plate_region}`
              : plateDisplay(plate),
            driverSnapshot: existingVehiclesOnly
              ? vehicleRow?.driver_name || ''
              : candidate.vehicle.driverName || vehicleRow?.driver_name || vehicleValues.driverName || '',
            camera: inspection.camera,
            gps: inspection.gps,
            fireExtinguisher: inspection.fireExtinguisher,
            lights: inspection.lights,
            shift: inspection.shift,
            recordingStart: inspection.recordingStart,
            recordingStartTime: inspection.recordingStartTime || null,
            recordingEnd: inspection.recordingEnd,
            recordingEndTime: inspection.recordingEndTime || null,
            inspectedAt: inspection.inspectedAt,
            inspectorId: actor.id,
            inspectorName: inspection.inspectorName || actor.fullName,
            type: requiresReason ? 'early' : 'regular',
            reason,
            notes: inspection.notes,
            result: inspectionResult(inspection) === 'failed' ? 'failed' : inspection.result || inspectionResult(inspection),
            source: candidate.source,
            rowNumber: candidate.rowNumber,
          };
          inspectionAction = 'create';
          inspectionSummary = `${inspectionRecord.type === 'early' ? 'فوق‌العاده' : 'دوره‌ای'} · شیفت ${inspectionRecord.shift} · ${inspectionRecord.result === 'failed' ? 'دارای نقص' : 'سالم'}`;
          plannedInspections.push(inspectionRecord);
          batchFingerprints.add(fingerprint);
          const nextHistory = activeHistory.get(vehicleId) || [];
          nextHistory.push({
            inspectedAt: inspection.inspectedAt,
            camera: inspection.camera,
            gps: inspection.gps,
            fireExtinguisher: inspection.fireExtinguisher,
            lights: inspection.lights,
          });
          activeHistory.set(vehicleId, nextHistory);
        }
      } else {
        blockedInspections += 1;
        errors.push(...inspectionErrors);
      }
    }

    if (warnings.length > 0) discrepancyRows += 1;
    publicRows.push({
      rowNumber: candidate.rowNumber,
      source: candidate.source,
      candidateId: candidate.candidateId,
      plate: candidate.plate ? plateDisplay(candidate.plate) : 'پلاک نامعتبر',
      driverName: existingVehiclesOnly
        ? group?.existing?.driver_name || ''
        : candidate.vehicle.driverName || group?.vehicleValues?.driverName || group?.existing?.driver_name || '',
      ownerName: existingVehiclesOnly
        ? group?.existing?.owner_name || ''
        : candidate.vehicle.ownerName || group?.vehicleValues?.ownerName || group?.existing?.owner_name || '',
      cameraAsset: existingVehiclesOnly ? group?.existing?.camera_asset || '' : candidate.vehicle.cameraAsset || group?.existing?.camera_asset || '',
      gpsAsset: existingVehiclesOnly ? group?.existing?.gps_asset || '' : candidate.vehicle.gpsAsset || group?.existing?.gps_asset || '',
      vehicleActive: existingVehiclesOnly
        ? group?.existing ? Boolean(group.existing.active) : null
        : candidate.vehicle.active ?? (group?.existing ? Boolean(group.existing.active) : null),
      vehicleNotes: existingVehiclesOnly
        ? group?.existing?.notes || ''
        : candidate.vehicle.notes || group?.vehicleValues?.notes || group?.existing?.notes || '',
      inspection: candidate.inspection,
      vehicleAction,
      vehicleId,
      inspectionAction,
      inspectionAt: candidate.inspection?.inspectedAt || '',
      inspectionSummary,
      errors: [...new Set(errors)],
      warnings: [...new Set(warnings)],
    });
  }

  const summary = {
    totalRows: candidates.length,
    importableRows: publicRows.filter((row) => row.inspectionAction === 'create' || (row.vehicleAction === 'create' && row.inspectionAction === 'none')).length,
    newVehicles: vehicleCreates.length,
    matchedVehicles,
    unknownPlates: publicRows.filter((row) => row.vehicleAction === 'unknown').length,
    invalidDates: candidates.filter((candidate) => candidate.inspectionErrors.some((error) => error.includes('تاریخ'))).length,
    invalidShifts: candidates.filter((candidate) => candidate.inspectionErrors.some((error) => error.includes('شیفت'))).length,
    incompleteRecordingRanges: candidates.filter((candidate) => candidate.inspectionErrors.some((error) => error.includes('ضبط') && /(بازه|ساعت|زمان)/.test(error))).length,
    unknownEquipment: candidates.filter((candidate) => candidate.inspection &&
      ['camera', 'gps', 'fireExtinguisher', 'lights'].some((key) => candidate.inspection[key] === 'na')).length,
    manualReview: publicRows.filter((row) => row.errors.length > 0 || row.warnings.length > 0).length,
    newInspections: plannedInspections.length,
    duplicateInspections,
    blockedInspections,
    blockedVehicles: publicRows.filter((row) => row.vehicleAction === 'blocked' || row.vehicleAction === 'ambiguous').length,
    discrepancies: discrepancyRows,
  };
  return { rows: publicRows, vehicleCreates, inspections: plannedInspections, summary };
}

async function buildPlan(executor, candidates, plannedVehicleIds, actor, lock = false, options = {}) {
  const vehicles = await loadVehicles(executor, candidates, lock);
  const validIds = vehicles.map((row) => row.id);
  const inspections = await loadInspections(executor, validIds, lock);
  return createImportPlan(candidates, vehicles, inspections, plannedVehicleIds, actor, options);
}

function signature(plan) {
  return JSON.stringify({
    rows: plan.rows.map((row) => [
      row.rowNumber,
      row.source,
      row.plate,
      row.vehicleAction,
      row.vehicleId,
      row.driverName,
      row.ownerName,
      row.cameraAsset,
      row.gpsAsset,
      row.inspection,
      row.inspectionAction,
      row.errors,
      row.warnings,
    ]),
    vehicles: plan.vehicleCreates,
    inspections: plan.inspections.map(({ id: _id, ...inspection }) => inspection),
  });
}

function removeExpiredPreviews() {
  const now = Date.now();
  for (const [id, batch] of previewBatches) {
    if (batch.expiresAt <= now && !batch.completed) previewBatches.delete(id);
  }
}

export async function createVehicleImportPreview(inputRows, actor, fileName = '', options = {}) {
  if (!Array.isArray(inputRows) || inputRows.length === 0) throw new Error('فایل هیچ ردیفی برای پیش‌نمایش ندارد.');
  if (inputRows.length > MAX_IMPORT_ROWS) throw new Error(`حداکثر ${MAX_IMPORT_ROWS} ردیف در هر مرحله قابل پیش‌نمایش است.`);
  const normalizedOptions = { existingVehiclesOnly: options.existingVehiclesOnly === true };
  const candidates = inputRows.map((candidate, index) => normalizeCandidate(candidate, index, {
    requireRecordingTimes: normalizedOptions.existingVehiclesOnly,
  }));
  const plannedVehicleIds = new Map();
  removeExpiredPreviews();
  const plan = await buildPlan({ query }, candidates, plannedVehicleIds, actor, false, normalizedOptions);
  for (const [id, batch] of previewBatches) {
    if (batch.actorId === actor.id) previewBatches.delete(id);
  }
  while (previewBatches.size >= 100) previewBatches.delete(previewBatches.keys().next().value);
  const importId = crypto.randomUUID();
  const expiresAt = Date.now() + PREVIEW_TTL_MS;
  previewBatches.set(importId, {
    importId,
    actorId: actor.id,
    candidates,
    plannedVehicleIds,
    existingVehiclesOnly: normalizedOptions.existingVehiclesOnly,
    fileName: cleanText(fileName, 180) || 'فایل اکسل',
    expiresAt,
    signature: signature(plan),
    completed: null,
  });
  return { importId, expiresAt: new Date(expiresAt).toISOString(), rows: plan.rows, summary: plan.summary };
}

export async function confirmVehicleImport(importId, actor, auditReason) {
  removeExpiredPreviews();
  const batch = previewBatches.get(String(importId || ''));
  if (!batch || batch.expiresAt <= Date.now()) throw new Error('پیش‌نمایش منقضی شده است؛ فایل را دوباره پیش‌نمایش کنید.');
  if (batch.actorId !== actor.id) throw new Error('این پیش‌نمایش برای حساب دیگری ساخته شده است.');
  if (batch.completed) return batch.completed;
  if (batch.confirming) return batch.confirming;

  const reason = cleanText(auditReason, 2000);
  if (reason.length < 3) throw new Error('دلیل تأیید درون‌ریزی الزامی است.');

  batch.confirming = (async () => {
    const result = await withTransaction(async (tx) => {
    const plan = await buildPlan(tx, batch.candidates, batch.plannedVehicleIds, actor, true, {
      existingVehiclesOnly: batch.existingVehiclesOnly,
    });
    if (signature(plan) !== batch.signature) {
      throw new Error('اطلاعات دیتابیس پس از پیش‌نمایش تغییر کرده است؛ برای جلوگیری از ثبت اشتباه، دوباره پیش‌نمایش بگیرید.');
    }

    const now = sqlDateTime();
    for (const item of plan.vehicleCreates) {
      await tx.run(
        `INSERT INTO vehicles
          (id, plate_left, plate_letter, plate_right, plate_region, driver_name, owner_name,
           camera_asset, gps_asset, active, notes, created_at, created_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [item.vehicleId, item.plate.left, item.plate.letter, item.plate.right, item.plate.region,
          item.values.driverName, item.values.ownerName, item.values.cameraAsset, item.values.gpsAsset || '',
          item.values.active === false ? 0 : 1, item.values.notes || '', now, actor.fullName],
      );
      await tx.run(
        `INSERT INTO activity_logs (id, at, user_id, user_name, action, description, entity_type, entity_id)
         VALUES (?,?,?,?,?,?,?,?)`,
        [crypto.randomUUID(), now, actor.id, actor.fullName, 'vehicle.create',
          `ثبت خودرو از درون‌ریزی «${batch.fileName}»: ${plateDisplay(item.plate)}`, 'vehicle', item.vehicleId],
      );
      await tx.run(
        `INSERT INTO admin_audit_logs
          (id, actor_id, actor_name, operation, entity_type, entity_id, before_data, after_data, reason, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [crypto.randomUUID(), actor.id, actor.fullName, 'create', 'vehicle', item.vehicleId, null,
          JSON.stringify({ ...item.values, plate: item.plate, createdAt: now }), `${reason} — ${batch.fileName}`, now],
      );
    }

    for (const inspection of plan.inspections) {
      const importSource = inspection.source || `ردیف ${inspection.rowNumber}`;
      await tx.run(
        `INSERT INTO inspections
          (id, vehicle_id, plate_snapshot, driver_snapshot, camera, gps, fire_extinguisher, lights,
           shift, recording_start, recording_start_time, recording_end, recording_end_time,
           inspected_at, inspector_id, inspector_name, type, reason, notes, result, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [inspection.id, inspection.vehicleId, inspection.plateSnapshot, inspection.driverSnapshot,
          inspection.camera, inspection.gps, inspection.fireExtinguisher, inspection.lights, inspection.shift,
          inspection.recordingStart, inspection.recordingStartTime, inspection.recordingEnd, inspection.recordingEndTime,
          sqlDateTime(inspection.inspectedAt), actor.id,
          inspection.inspectorName, inspection.type, inspection.reason, inspection.notes, inspection.result, now],
      );
      await tx.run(
        `INSERT INTO activity_logs (id, at, user_id, user_name, action, description, entity_type, entity_id)
         VALUES (?,?,?,?,?,?,?,?)`,
        [crypto.randomUUID(), now, actor.id, actor.fullName, 'inspection.create',
          `ثبت سابقه بازرسی از درون‌ریزی «${batch.fileName}»؛ ${importSource} برای ${inspection.plateSnapshot}`,
          'inspection', inspection.id],
      );
      await tx.run(
        `INSERT INTO admin_audit_logs
          (id, actor_id, actor_name, operation, entity_type, entity_id, before_data, after_data, reason, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [crypto.randomUUID(), actor.id, actor.fullName, 'create', 'inspection', inspection.id, null,
          JSON.stringify({ ...inspection, createdAt: now }), `${reason} — ${batch.fileName} — ${importSource}`, now],
      );
    }

    const result = {
      vehiclesCreated: plan.vehicleCreates.length,
      inspectionsCreated: plan.inspections.length,
      duplicateInspectionsSkipped: plan.summary.duplicateInspections,
      blockedInspectionsSkipped: plan.summary.blockedInspections,
      blockedVehiclesSkipped: plan.summary.blockedVehicles,
      unknownVehiclesSkipped: plan.summary.unknownPlates,
      discrepancies: plan.summary.discrepancies,
      importedRows: plan.rows.length,
    };
    const summary = { ...result, fileName: batch.fileName };
    await tx.run(
      `INSERT INTO activity_logs (id, at, user_id, user_name, action, description, entity_type, entity_id)
       VALUES (?,?,?,?,?,?,?,?)`,
      [crypto.randomUUID(), now, actor.id, actor.fullName, 'vehicle.import',
        `تأیید درون‌ریزی «${batch.fileName}»: ${result.vehiclesCreated} خودرو و ${result.inspectionsCreated} سابقه جدید`,
        'vehicle_import', batch.importId],
    );
    await tx.run(
      `INSERT INTO admin_audit_logs
        (id, actor_id, actor_name, operation, entity_type, entity_id, before_data, after_data, reason, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [crypto.randomUUID(), actor.id, actor.fullName, 'create', 'vehicle_import', batch.importId, null,
        JSON.stringify(summary), `${reason} — ${batch.fileName}`, now],
    );
    return result;
    });
    batch.completed = result;
    return result;
  })();

  try {
    return await batch.confirming;
  } finally {
    batch.confirming = null;
  }
}

