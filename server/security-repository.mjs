import { query, run } from './db.mjs';
import { addLog, toSqlDateTime } from './repository.mjs';

const asIso = (value) => {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  return text.includes('T') ? (text.endsWith('Z') ? text : `${text}Z`) : `${text.replace(' ', 'T')}Z`;
};

const mapLine = (row) => ({
  id: row.id,
  name: row.name,
  division: row.division || '',
  active: Boolean(row.active),
});

const mapShift = (row) => ({
  id: row.id,
  name: row.name,
  startTime: row.start_time,
  endTime: row.end_time,
  active: Boolean(row.active),
});

const mapEvent = (row) => ({
  id: row.id,
  plate: row.plate,
  vehicleId: row.vehicle_id || '',
  direction: row.direction,
  lineId: row.line_id || '',
  division: row.division || '',
  driverName: row.driver_name || '',
  carrier: row.carrier || '',
  cargo: row.cargo || '',
  occurredAt: asIso(row.occurred_at),
  notes: row.notes || '',
  createdByName: row.created_by_name,
  createdAt: asIso(row.created_at),
});

const mapViolation = (row) => ({
  id: row.id,
  plate: row.plate,
  vehicleId: row.vehicle_id || '',
  type: row.violation_type,
  severity: row.severity,
  status: row.status,
  details: row.details,
  reportedByName: row.reported_by_name,
  createdAt: asIso(row.created_at),
});

const mapNotification = (row) => ({
  id: row.id,
  title: row.title,
  body: row.body,
  entityType: row.entity_type,
  entityId: row.entity_id,
  readAt: row.read_at ? asIso(row.read_at) : null,
  createdAt: asIso(row.created_at),
});

const cleanPlate = (value) => String(value || '')
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/ایران|iran/gi, '')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .toLowerCase();

export async function getOpenSecurityViolations(limit = 5) {
  const rows = await query(
    "SELECT * FROM security_violations WHERE status = 'open' ORDER BY created_at DESC LIMIT ?",
    [limit],
  );
  return rows.map(mapViolation);
}

export async function getSecurityBootstrap(userId) {
  const [lineRows, shiftRows, eventRows, violationRows, notificationRows, historyRows] = await Promise.all([
    query('SELECT * FROM security_lines ORDER BY active DESC, division, name'),
    query('SELECT * FROM security_shifts ORDER BY active DESC, start_time, name'),
    query('SELECT * FROM security_gate_events ORDER BY occurred_at DESC LIMIT 500'),
    query("SELECT * FROM security_violations ORDER BY (status = 'open') DESC, created_at DESC LIMIT 300"),
    query('SELECT * FROM internal_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', [userId]),
    query("SELECT id, at, user_id, user_name, action, description, entity_type, entity_id FROM activity_logs WHERE entity_type = 'security' ORDER BY at DESC LIMIT 200"),
  ]);
  return {
    lines: lineRows.map(mapLine),
    shifts: shiftRows.map(mapShift),
    events: eventRows.map(mapEvent),
    violations: violationRows.map(mapViolation),
    notifications: notificationRows.map(mapNotification),
    history: historyRows.map((row) => ({
      id: row.id,
      at: asIso(row.at),
      userName: row.user_name,
      action: row.action,
      description: row.description,
      entityId: row.entity_id,
    })),
  };
}

export async function searchSecurityVehicles(search) {
  const normalized = cleanPlate(search);
  const text = String(search || '').trim();
  if (normalized.length < 2 && text.length < 2) return [];
  const like = `%${text}%`;
  const plateLike = `%${normalized}%`;
  const rows = await query(
    `SELECT v.id, v.plate_left, v.plate_letter, v.plate_right, v.plate_region,
       v.driver_name, v.owner_name, v.active, v.camera_asset, v.gps_asset,
       (SELECT COUNT(*) FROM vehicle_photos p WHERE p.vehicle_id = v.id) AS photo_count
     FROM vehicles v
     WHERE v.archived_at IS NULL AND (
       v.driver_name LIKE ? OR v.owner_name LIKE ? OR v.camera_asset LIKE ? OR v.gps_asset LIKE ?
       OR REPLACE(CONCAT(v.plate_left, v.plate_letter, v.plate_right, v.plate_region), ' ', '') LIKE ?
     )
     ORDER BY v.active DESC, v.created_at DESC LIMIT 40`,
    [like, like, like, like, plateLike],
  );
  return rows.map((row) => ({
    id: row.id,
    plate: { left: row.plate_left, letter: row.plate_letter, right: row.plate_right, region: row.plate_region },
    driverName: row.driver_name,
    ownerName: row.owner_name,
    cameraAsset: row.camera_asset,
    gpsAsset: row.gps_asset || '',
    active: Boolean(row.active),
    photoCount: Number(row.photo_count || 0),
  }));
}

async function matchVehicleId(plate) {
  const normalized = cleanPlate(plate);
  if (!normalized) return null;
  const rows = await query(
    `SELECT id, plate_left, plate_letter, plate_right, plate_region FROM vehicles
     WHERE archived_at IS NULL ORDER BY created_at DESC LIMIT 5000`,
  );
  const found = rows.find((row) => cleanPlate(`${row.plate_left}${row.plate_letter}${row.plate_right}${row.plate_region}`) === normalized);
  return found?.id || null;
}

export async function createGateEvent(payload, actor) {
  let division = '';
  if (payload.lineId) {
    const lines = await query('SELECT division FROM security_lines WHERE id = ? AND active = 1 LIMIT 1', [payload.lineId]);
    if (!lines[0]) throw new Error('خط حراست انتخاب‌شده معتبر یا فعال نیست.');
    division = lines[0].division || '';
  }
  const vehicleId = await matchVehicleId(payload.plate);
  await run(
    `INSERT INTO security_gate_events
      (id, plate, vehicle_id, direction, line_id, division, driver_name, carrier, cargo, occurred_at,
       notes, created_by_id, created_by_name, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [payload.id, payload.plate, vehicleId, payload.direction, payload.lineId || null, division,
      payload.driverName, payload.carrier, payload.cargo, toSqlDateTime(payload.occurredAt),
      payload.notes, actor.id, actor.fullName, toSqlDateTime()],
  );
  await addLog(actor, 'security.event', `ثبت ${payload.direction === 'entry' ? 'ورود' : 'خروج'} کامیون ${payload.plate}${division ? ` در ${division}` : ''}`, 'security', payload.id);
}

export async function createSecurityViolation(payload, actor) {
  const vehicleId = await matchVehicleId(payload.plate);
  await run(
    `INSERT INTO security_violations
      (id, plate, vehicle_id, violation_type, severity, status, details, reported_by_id, reported_by_name, created_at)
     VALUES (?,?,?,?,?,'open',?,?,?,?)`,
    [payload.id, payload.plate, vehicleId, payload.type, payload.severity, payload.details,
      actor.id, actor.fullName, toSqlDateTime()],
  );

  const recipients = await query("SELECT id FROM users WHERE active = 1 AND role_id IN ('admin','manager','guard')");
  for (const recipient of recipients) {
    await run(
      `INSERT INTO internal_notifications (id, user_id, title, body, entity_type, entity_id, created_at)
       VALUES (?,?,?,?,?,?,?)`,
      [`ntf-${payload.id}-${recipient.id}`, recipient.id, `تخلف جدید برای پلاک ${payload.plate}`,
        `${payload.type}: ${payload.details}`.slice(0, 500), 'violation', payload.id, toSqlDateTime()],
    );
  }
  await addLog(actor, 'security.violation', `ثبت تخلف ${payload.type} برای پلاک ${payload.plate} (${payload.severity})`, 'security', payload.id);
}

export async function setSecurityViolationStatus(id, status, actor) {
  const rows = await query('SELECT plate, violation_type, status FROM security_violations WHERE id = ? LIMIT 1', [id]);
  if (!rows[0]) throw new Error('تخلف یافت نشد.');
  if (rows[0].status === status) return;
  await run('UPDATE security_violations SET status = ? WHERE id = ?', [status, id]);
  await addLog(
    actor,
    'security.violation.status',
    `${status === 'closed' ? 'بستن' : 'بازگشایی'} پیگیری تخلف ${rows[0].violation_type} برای پلاک ${rows[0].plate}`,
    'security',
    id,
  );
}

export async function createSecurityLine(payload, actor) {
  await run(
    `INSERT INTO security_lines (id, name, division, active, created_by_id, created_by_name, created_at)
     VALUES (?,?,?,?,?,?,?)`,
    [payload.id, payload.name, payload.division, 1, actor.id, actor.fullName, toSqlDateTime()],
  );
  await addLog(actor, 'security.line', `افزودن خط حراست «${payload.name}» در تقسیم‌بندی «${payload.division}»`, 'security', payload.id);
}

export async function setSecurityLineActive(id, active, actor) {
  const rows = await query('SELECT name FROM security_lines WHERE id = ? LIMIT 1', [id]);
  if (!rows[0]) throw new Error('خط حراست یافت نشد.');
  await run('UPDATE security_lines SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
  await addLog(actor, 'security.line', `${active ? 'فعال‌سازی' : 'غیرفعال‌سازی'} خط حراست «${rows[0].name}»`, 'security', id);
}

export async function createSecurityShift(payload, actor) {
  await run(
    `INSERT INTO security_shifts (id, name, start_time, end_time, active, created_at) VALUES (?,?,?,?,1,?)`,
    [payload.id, payload.name, payload.startTime, payload.endTime, toSqlDateTime()],
  );
  await addLog(actor, 'security.shift', `افزودن شیفت حراست «${payload.name}»`, 'security', payload.id);
}

export async function setSecurityShiftActive(id, active, actor) {
  const rows = await query('SELECT name FROM security_shifts WHERE id = ? LIMIT 1', [id]);
  if (!rows[0]) throw new Error('شیفت حراست یافت نشد.');
  await run('UPDATE security_shifts SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
  await addLog(actor, 'security.shift', `${active ? 'فعال‌سازی' : 'غیرفعال‌سازی'} شیفت «${rows[0].name}»`, 'security', id);
}

export async function markNotificationRead(id, userId) {
  await run('UPDATE internal_notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [toSqlDateTime(), id, userId]);
}

export async function createVehiclePhoto(photo, actor) {
  const vehicles = await query('SELECT id, plate_left, plate_letter, plate_right FROM vehicles WHERE id = ? LIMIT 1', [photo.vehicleId]);
  if (!vehicles[0]) throw new Error('خودرو یافت نشد.');
  await run(
    `INSERT INTO vehicle_photos (id, vehicle_id, file_name, mime_type, size_bytes, uploaded_by_id, uploaded_by_name, uploaded_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [photo.id, photo.vehicleId, photo.fileName, photo.mimeType, photo.sizeBytes, actor.id, actor.fullName, toSqlDateTime()],
  );
  await addLog(actor, 'vehicle.photo', `بارگذاری تصویر برای پلاک ${vehicles[0].plate_left} ${vehicles[0].plate_letter} ${vehicles[0].plate_right}`, 'vehicle', photo.vehicleId);
}

export async function latestVehiclePhoto(vehicleId) {
  const rows = await query('SELECT file_name, mime_type FROM vehicle_photos WHERE vehicle_id = ? ORDER BY uploaded_at DESC LIMIT 1', [vehicleId]);
  return rows[0] ? { fileName: rows[0].file_name, mimeType: rows[0].mime_type } : null;
}
