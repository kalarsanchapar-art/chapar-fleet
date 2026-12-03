import crypto from 'node:crypto';
import { query, run, withTransaction } from './db.mjs';
import { inspectionResult } from './rules.mjs';

const PAGE_SIZE = 25;
const STATUS_VALUES = ['ok', 'faulty', 'missing', 'na'];
const OPERATIONS = ['create', 'edit', 'delete', 'restore'];

function toIso(value) {
  if (!value) return '';
  const text = String(value);
  return text.includes('T') ? (text.endsWith('Z') ? text : `${text}Z`) : `${text.replace(' ', 'T')}Z`;
}

function toSqlDateTime(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('تاریخ بازرسی معتبر نیست.');
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function isDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function mapManagedInspection(row) {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    plateSnapshot: row.plate_snapshot,
    driverSnapshot: row.driver_snapshot,
    camera: row.camera,
    gps: row.gps,
    fireExtinguisher: row.fire_extinguisher,
    lights: row.lights,
    shift: row.shift,
    recordingStart: String(row.recording_start).slice(0, 10),
    recordingStartTime: row.recording_start_time ? String(row.recording_start_time).slice(0, 8) : '',
    recordingEnd: String(row.recording_end).slice(0, 10),
    recordingEndTime: row.recording_end_time ? String(row.recording_end_time).slice(0, 8) : '',
    inspectedAt: toIso(row.inspected_at),
    inspectorId: row.inspector_id,
    inspectorName: row.inspector_name,
    type: row.type,
    reason: row.reason || '',
    notes: row.notes || '',
    result: row.result,
    createdAt: toIso(row.created_at),
    deletedAt: row.deleted_at ? toIso(row.deleted_at) : null,
    deletedById: row.deleted_by_id || null,
    deletedByName: row.deleted_by_name || null,
  };
}

function parseSnapshot(value) {
  if (!value) return null;
  try {
    return JSON.parse(String(value));
  } catch {
    return null;
  }
}

function mapAudit(row) {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    operation: row.operation,
    entityType: row.entity_type,
    entityId: row.entity_id,
    before: parseSnapshot(row.before_data),
    after: parseSnapshot(row.after_data),
    reason: row.reason,
    at: toIso(row.created_at),
  };
}

function pagination(pageValue) {
  const page = Math.max(1, Math.min(100000, Number.parseInt(String(pageValue || '1'), 10) || 1));
  return { page, offset: (page - 1) * PAGE_SIZE, pageSize: PAGE_SIZE };
}

function validateDateFilters(from, to) {
  if (from && !isDateKey(from)) throw new Error('تاریخ شروع فیلتر معتبر نیست.');
  if (to && !isDateKey(to)) throw new Error('تاریخ پایان فیلتر معتبر نیست.');
  if (from && to && from > to) throw new Error('تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.');
}

export async function listManagedInspections({ search = '', from = '', to = '', status = 'all', page: pageValue = '1' } = {}) {
  if (!['all', 'active', 'deleted'].includes(status)) throw new Error('فیلتر وضعیت گزارش معتبر نیست.');
  validateDateFilters(from, to);
  const clauses = [];
  const values = [];
  if (status === 'active') clauses.push('deleted_at IS NULL');
  if (status === 'deleted') clauses.push('deleted_at IS NOT NULL');
  if (from) {
    clauses.push('inspected_at >= ?');
    values.push(`${from} 00:00:00`);
  }
  if (to) {
    clauses.push('inspected_at < DATE_ADD(?, INTERVAL 1 DAY)');
    values.push(`${to} 00:00:00`);
  }
  const text = cleanText(search, 120);
  if (text) {
    clauses.push('(id LIKE ? OR plate_snapshot LIKE ? OR driver_snapshot LIKE ? OR inspector_name LIKE ? OR notes LIKE ?)');
    const like = `%${text}%`;
    values.push(like, like, like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { page, offset, pageSize } = pagination(pageValue);
  const [counts, rows] = await Promise.all([
    query(`SELECT COUNT(*) AS total FROM inspections ${where}`, values),
    query(`SELECT * FROM inspections ${where} ORDER BY inspected_at DESC, created_at DESC LIMIT ${PAGE_SIZE} OFFSET ?`, [...values, offset]),
  ]);
  return { inspections: rows.map(mapManagedInspection), total: Number(counts[0]?.total || 0), page, pageSize };
}

export async function listInspectionAudit({ search = '', from = '', to = '', operation = 'all', actorId = '', page: pageValue = '1' } = {}) {
  if (operation !== 'all' && !OPERATIONS.includes(operation)) throw new Error('فیلتر نوع عملیات معتبر نیست.');
  validateDateFilters(from, to);
  const clauses = ["entity_type = 'inspection'"];
  const values = [];
  if (operation !== 'all') {
    clauses.push('operation = ?');
    values.push(operation);
  }
  if (actorId) {
    clauses.push('actor_id = ?');
    values.push(cleanText(actorId, 64));
  }
  if (from) {
    clauses.push('created_at >= ?');
    values.push(`${from} 00:00:00`);
  }
  if (to) {
    clauses.push('created_at < DATE_ADD(?, INTERVAL 1 DAY)');
    values.push(`${to} 00:00:00`);
  }
  const text = cleanText(search, 120);
  if (text) {
    clauses.push('(actor_name LIKE ? OR entity_id LIKE ? OR reason LIKE ?)');
    const like = `%${text}%`;
    values.push(like, like, like);
  }
  const where = `WHERE ${clauses.join(' AND ')}`;
  const { page, offset, pageSize } = pagination(pageValue);
  const [counts, rows, users] = await Promise.all([
    query(`SELECT COUNT(*) AS total FROM admin_audit_logs ${where}`, values),
    query(`SELECT * FROM admin_audit_logs ${where} ORDER BY created_at DESC LIMIT ${PAGE_SIZE} OFFSET ?`, [...values, offset]),
    query("SELECT DISTINCT actor_id, actor_name FROM admin_audit_logs WHERE entity_type = 'inspection' ORDER BY actor_name"),
  ]);
  return {
    entries: rows.map(mapAudit),
    total: Number(counts[0]?.total || 0),
    page,
    pageSize,
    users: users.map((row) => ({ id: row.actor_id, name: row.actor_name })),
  };
}

async function recordInspectionAudit(executor, { actor, operation, inspectionId, before = null, after = null, reason }) {
  if (!OPERATIONS.includes(operation)) throw new Error('نوع عملیات مدیریتی معتبر نیست.');
  const auditReason = cleanText(reason, 2000);
  if (!auditReason) throw new Error('دلیل عملیات الزامی است.');
  await executor.run(
    `INSERT INTO admin_audit_logs
      (id, actor_id, actor_name, operation, entity_type, entity_id, before_data, after_data, reason, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [crypto.randomUUID(), actor.id, actor.fullName, operation, 'inspection', String(inspectionId),
      before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, auditReason, toSqlDateTime()],
  );
}

function normalizeInspection(payload) {
  const inspection = {
    vehicleId: cleanText(payload?.vehicleId, 64),
    plateSnapshot: cleanText(payload?.plateSnapshot, 64),
    driverSnapshot: cleanText(payload?.driverSnapshot, 160),
    camera: String(payload?.camera || ''),
    gps: String(payload?.gps || 'na'),
    fireExtinguisher: String(payload?.fireExtinguisher || ''),
    lights: String(payload?.lights || ''),
    shift: String(payload?.shift || ''),
    recordingStart: String(payload?.recordingStart || '').slice(0, 10),
    recordingStartTime: String(payload?.recordingStartTime || '').slice(0, 8),
    recordingEnd: String(payload?.recordingEnd || '').slice(0, 10),
    recordingEndTime: String(payload?.recordingEndTime || '').slice(0, 8),
    inspectedAt: String(payload?.inspectedAt || ''),
    inspectorId: cleanText(payload?.inspectorId, 64),
    inspectorName: cleanText(payload?.inspectorName, 160),
    type: String(payload?.type || ''),
    reason: cleanText(payload?.reason, 10000),
    notes: cleanText(payload?.notes, 10000),
  };
  if (!inspection.vehicleId || !inspection.plateSnapshot || !inspection.driverSnapshot || !inspection.inspectorId || !inspection.inspectorName) {
    throw new Error('خودرو، پلاک، راننده و اطلاعات بازرس الزامی است.');
  }
  if (![inspection.camera, inspection.gps, inspection.fireExtinguisher, inspection.lights].every((status) => STATUS_VALUES.includes(status))) {
    throw new Error('وضعیت تجهیزات معتبر نیست.');
  }
  if (!['A', 'B', 'C'].includes(inspection.shift)) throw new Error('شیفت کاری نامعتبر است.');
  if (!['regular', 'early'].includes(inspection.type)) throw new Error('نوع بازرسی معتبر نیست.');
  if (!isDateKey(inspection.recordingStart) || !isDateKey(inspection.recordingEnd) || inspection.recordingStart > inspection.recordingEnd) {
    throw new Error('بازه تاریخ ضبط دوربین معتبر نیست.');
  }
  const validTime = (value) => !value || /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
  if (!validTime(inspection.recordingStartTime) || !validTime(inspection.recordingEndTime) ||
      Boolean(inspection.recordingStartTime) !== Boolean(inspection.recordingEndTime)) {
    throw new Error('ساعت شروع و پایان ضبط باید معتبر و هر دو وارد شوند.');
  }
  if (inspection.recordingStart === inspection.recordingEnd && inspection.recordingStartTime &&
      inspection.recordingStartTime > inspection.recordingEndTime) {
    throw new Error('زمان شروع ضبط نمی‌تواند بعد از زمان پایان باشد.');
  }
  if (inspection.recordingStartTime) inspection.recordingStartTime = inspection.recordingStartTime.length === 5 ? `${inspection.recordingStartTime}:00` : inspection.recordingStartTime;
  if (inspection.recordingEndTime) inspection.recordingEndTime = inspection.recordingEndTime.length === 5 ? `${inspection.recordingEndTime}:00` : inspection.recordingEndTime;
  const inspectedAt = new Date(inspection.inspectedAt);
  if (Number.isNaN(inspectedAt.getTime()) || inspectedAt.getTime() > Date.now() + 5 * 60 * 1000) {
    throw new Error('تاریخ بازرسی معتبر نیست و نمی‌تواند در آینده باشد.');
  }
  inspection.inspectedAt = inspectedAt.toISOString();
  if (inspection.type === 'early' && !inspection.reason) throw new Error('برای بازرسی فوق‌العاده ثبت دلیل الزامی است.');
  return { ...inspection, result: inspectionResult(inspection) };
}

async function getInspectionRow(executor, id, lock = false) {
  const rows = await executor.query(`SELECT * FROM inspections WHERE id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!rows[0]) throw new Error('گزارش بازرسی یافت نشد.');
  return rows[0];
}

export async function updateManagedInspection(id, payload, actor, reason) {
  return withTransaction(async (tx) => {
    const current = await getInspectionRow(tx, id, true);
    if (current.deleted_at) throw new Error('گزارش حذف‌شده را ابتدا بازیابی کنید.');
    const before = mapManagedInspection(current);
    const inspection = normalizeInspection(payload);
    const vehicles = await tx.query('SELECT id FROM vehicles WHERE id = ? LIMIT 1', [inspection.vehicleId]);
    if (!vehicles[0]) throw new Error('خودروی انتخاب‌شده یافت نشد.');
    await tx.run(
      `UPDATE inspections SET vehicle_id = ?, plate_snapshot = ?, driver_snapshot = ?, camera = ?, gps = ?,
        fire_extinguisher = ?, lights = ?, shift = ?, recording_start = ?, recording_start_time = ?,
        recording_end = ?, recording_end_time = ?, inspected_at = ?, inspector_id = ?, inspector_name = ?,
        type = ?, reason = ?, notes = ?, result = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [inspection.vehicleId, inspection.plateSnapshot, inspection.driverSnapshot, inspection.camera, inspection.gps,
        inspection.fireExtinguisher, inspection.lights, inspection.shift, inspection.recordingStart,
        inspection.recordingStartTime || null, inspection.recordingEnd, inspection.recordingEndTime || null,
        toSqlDateTime(inspection.inspectedAt), inspection.inspectorId,
        inspection.inspectorName, inspection.type, inspection.reason, inspection.notes, inspection.result, id],
    );
    const after = mapManagedInspection(await getInspectionRow(tx, id));
    await recordInspectionAudit(tx, { actor, operation: 'edit', inspectionId: id, before, after, reason });
    return after;
  });
}

export async function softDeleteInspection(id, actor, reason) {
  return withTransaction(async (tx) => {
    const current = await getInspectionRow(tx, id, true);
    if (current.deleted_at) throw new Error('این گزارش قبلاً حذف نرم شده است.');
    const before = mapManagedInspection(current);
    const deletedAt = toSqlDateTime();
    await tx.run(
      'UPDATE inspections SET deleted_at = ?, deleted_by_id = ?, deleted_by_name = ? WHERE id = ? AND deleted_at IS NULL',
      [deletedAt, actor.id, actor.fullName, id],
    );
    const after = mapManagedInspection(await getInspectionRow(tx, id));
    await recordInspectionAudit(tx, { actor, operation: 'delete', inspectionId: id, before, after, reason });
    return after;
  });
}

export async function restoreInspection(id, actor, reason) {
  return withTransaction(async (tx) => {
    const current = await getInspectionRow(tx, id, true);
    if (!current.deleted_at) throw new Error('این گزارش در حال حاضر حذف‌شده نیست.');
    const before = mapManagedInspection(current);
    await tx.run(
      'UPDATE inspections SET deleted_at = NULL, deleted_by_id = NULL, deleted_by_name = NULL WHERE id = ? AND deleted_at IS NOT NULL',
      [id],
    );
    const after = mapManagedInspection(await getInspectionRow(tx, id));
    await recordInspectionAudit(tx, { actor, operation: 'restore', inspectionId: id, before, after, reason });
    return after;
  });
}
