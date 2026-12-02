import { query, run } from './db.mjs';
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, effectivePermissions } from './permissions.mjs';
import { dateKeyInTehran, eligibility, inspectionResult } from './rules.mjs';

const LOG_LIMIT = 800;
const INSPECTION_LIMIT = 20000;

/* ── تبدیل مقادیر ───────────────────────────────────────────── */

export function toIso(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  if (text.includes('T')) return text.endsWith('Z') ? text : `${text}Z`;
  return `${text.replace(' ', 'T')}Z`;
}

export function toSqlDateTime(iso) {
  const time = iso ? new Date(iso) : new Date();
  return time.toISOString().slice(0, 19).replace('T', ' ');
}

function toSqlDate(key) {
  return String(key || '').slice(0, 10);
}

function bool(value) {
  return value ? 1 : 0;
}

/* ── نگاشت ردیف‌ها به شکل داده‌های سمت کاربر ───────────────── */

function mapVehicle(row) {
  return {
    id: row.id,
    plate: {
      left: row.plate_left,
      letter: row.plate_letter,
      right: row.plate_right,
      region: row.plate_region,
    },
    driverName: row.driver_name,
    ownerName: row.owner_name,
    cameraAsset: row.camera_asset,
    gpsAsset: row.gps_asset,
    active: Boolean(row.active),
    notes: row.notes || '',
    createdAt: toIso(row.created_at),
    createdBy: row.created_by || '',
  };
}

function mapInspection(row) {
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
    recordingStart: row.recording_start,
    recordingEnd: row.recording_end,
    inspectedAt: toIso(row.inspected_at),
    inspectorId: row.inspector_id,
    inspectorName: row.inspector_name,
    type: row.type,
    reason: row.reason || '',
    notes: row.notes || '',
    result: row.result,
    createdAt: toIso(row.created_at),
  };
}

function mapUser(row) {
  return {
    id: row.id,
    username: row.username,
    password: '',
    fullName: row.full_name,
    roleId: row.role_id,
    phone: row.phone || '',
    active: Boolean(row.active),
    createdAt: toIso(row.created_at),
    lastLoginAt: row.last_login_at ? toIso(row.last_login_at) : undefined,
  };
}

function mapLog(row) {
  return {
    id: row.id,
    at: toIso(row.at),
    userId: row.user_id,
    userName: row.user_name,
    action: row.action,
    description: row.description,
    entityType: row.entity_type,
    entityId: row.entity_id,
  };
}

function mapSettings(row) {
  if (!row) {
    return {
      companyName: 'شرکت کالا رسان چاپار',
      systemName: 'سامانه پایش ناوگان',
      logoDataUrl: '',
      logoLetter: 'چ',
      primaryColor: '#0e2b4d',
      accentColor: '#3d84c6',
    };
  }
  return {
    companyName: row.company_name,
    systemName: row.system_name,
    logoDataUrl: row.logo_data_url || '',
    logoLetter: row.logo_letter || 'چ',
    primaryColor: row.primary_color || '#0e2b4d',
    accentColor: row.accent_color || '#3d84c6',
  };
}

/* ── خواندن داده‌ها ─────────────────────────────────────────── */

export async function loadPermissions() {
  const rows = await query('SELECT role_id, permission FROM role_permissions');
  const stored = { admin: [], manager: [], inspector: [], viewer: [] };
  rows.forEach((row) => {
    if (stored[row.role_id]) stored[row.role_id].push(row.permission);
  });
  return {
    admin: [...ALL_PERMISSIONS],
    manager: effectivePermissions('manager', stored.manager),
    inspector: effectivePermissions('inspector', stored.inspector),
    viewer: effectivePermissions('viewer', stored.viewer),
  };
}

export async function getBootstrap() {
  const [vehicleRows, inspectionRows, userRows, logRows, permissionRows, settingsRows] =
    await Promise.all([
      query('SELECT * FROM vehicles ORDER BY created_at DESC'),
      query(`SELECT * FROM inspections ORDER BY inspected_at DESC LIMIT ${INSPECTION_LIMIT}`),
      query('SELECT * FROM users ORDER BY created_at ASC'),
      query(`SELECT * FROM activity_logs ORDER BY at DESC LIMIT ${LOG_LIMIT}`),
      query('SELECT role_id, permission FROM role_permissions'),
      query('SELECT * FROM app_settings WHERE id = 1'),
    ]);

  const stored = { admin: [], manager: [], inspector: [], viewer: [] };
  permissionRows.forEach((row) => {
    if (stored[row.role_id]) stored[row.role_id].push(row.permission);
  });

  return {
    version: 1,
    vehicles: vehicleRows.map(mapVehicle),
    inspections: inspectionRows.map(mapInspection),
    users: userRows.map(mapUser),
    logs: logRows.map(mapLog),
    permissions: {
      admin: [...ALL_PERMISSIONS],
      manager: effectivePermissions('manager', stored.manager),
      inspector: effectivePermissions('inspector', stored.inspector),
      viewer: effectivePermissions('viewer', stored.viewer),
    },
    settings: mapSettings(settingsRows[0]),
  };
}

export async function findUserByUsername(username) {
  const rows = await query('SELECT * FROM users WHERE username = ? LIMIT 1', [
    String(username || '').trim().toLowerCase(),
  ]);
  return rows[0] ? { row: rows[0], user: mapUser(rows[0]) } : null;
}

export async function touchLogin(userId) {
  await run('UPDATE users SET last_login_at = ? WHERE id = ?', [toSqlDateTime(), userId]);
}

export async function addLog(actor, action, description, entityType, entityId) {
  await run(
    'INSERT INTO activity_logs (id, at, user_id, user_name, action, description, entity_type, entity_id) VALUES (?,?,?,?,?,?,?,?)',
    [
      `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      toSqlDateTime(),
      actor.id,
      actor.fullName,
      action,
      description,
      entityType,
      String(entityId || ''),
    ],
  );
}

/* ── خودروها ────────────────────────────────────────────────── */

export async function createVehicle(payload, actor) {
  const plate = payload.plate || {};
  const duplicate = await query(
    'SELECT id FROM vehicles WHERE plate_left = ? AND plate_letter = ? AND plate_right = ? AND plate_region = ? LIMIT 1',
    [plate.left, plate.letter, plate.right, plate.region],
  );
  if (duplicate.length > 0) {
    throw new Error('خودرویی با این پلاک در سامانه ثبت شده است.');
  }

  await run(
    `INSERT INTO vehicles
      (id, plate_left, plate_letter, plate_right, plate_region, driver_name, owner_name,
       camera_asset, gps_asset, active, notes, created_at, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      payload.id,
      plate.left,
      plate.letter,
      plate.right,
      plate.region,
      payload.driverName,
      payload.ownerName,
      payload.cameraAsset,
      payload.gpsAsset,
      bool(payload.active !== false),
      payload.notes || '',
      toSqlDateTime(),
      actor.fullName,
    ],
  );

  await addLog(
    actor,
    'vehicle.create',
    `ثبت خودرو جدید به نام راننده ${payload.driverName}`,
    'vehicle',
    payload.id,
  );
}

export async function updateVehicleRecord(id, payload, actor) {
  const plate = payload.plate || {};
  const duplicate = await query(
    'SELECT id FROM vehicles WHERE plate_left = ? AND plate_letter = ? AND plate_right = ? AND plate_region = ? AND id <> ? LIMIT 1',
    [plate.left, plate.letter, plate.right, plate.region, id],
  );
  if (duplicate.length > 0) {
    throw new Error('خودروی دیگری با این پلاک ثبت شده است.');
  }

  await run(
    `UPDATE vehicles SET plate_left = ?, plate_letter = ?, plate_right = ?, plate_region = ?,
       driver_name = ?, owner_name = ?, camera_asset = ?, gps_asset = ?, active = ?, notes = ?
     WHERE id = ?`,
    [
      plate.left,
      plate.letter,
      plate.right,
      plate.region,
      payload.driverName,
      payload.ownerName,
      payload.cameraAsset,
      payload.gpsAsset,
      bool(payload.active !== false),
      payload.notes || '',
      id,
    ],
  );

  await addLog(actor, 'vehicle.update', `ویرایش اطلاعات خودرو ${payload.driverName}`, 'vehicle', id);
}

/* ── بازرسی‌ها ──────────────────────────────────────────────── */

const STATUS_VALUES = ['ok', 'faulty', 'missing', 'na'];

export async function createInspection(payload, actor) {
  const vehicles = await query('SELECT * FROM vehicles WHERE id = ? LIMIT 1', [payload.vehicleId]);
  if (vehicles.length === 0) throw new Error('خودرو انتخاب نشده است.');

  const keys = ['camera', 'gps', 'fireExtinguisher', 'lights'];
  keys.forEach((key) => {
    if (!STATUS_VALUES.includes(payload[key])) {
      throw new Error('وضعیت تجهیزات باید مشخص شود.');
    }
  });
  if (!['A', 'B', 'C'].includes(payload.shift)) throw new Error('شیفت کاری نامعتبر است.');
  if (!payload.recordingStart || !payload.recordingEnd) {
    throw new Error('تاریخ شروع و پایان ضبط دوربین الزامی است.');
  }
  if (toSqlDate(payload.recordingStart) > toSqlDate(payload.recordingEnd)) {
    throw new Error('تاریخ شروع ضبط نمی‌تواند بعد از تاریخ پایان باشد.');
  }

  const inspectedAt = payload.inspectedAt ? new Date(payload.inspectedAt) : new Date();
  if (Number.isNaN(inspectedAt.getTime())) throw new Error('تاریخ بازرسی نامعتبر است.');
  if (dateKeyInTehran(inspectedAt.toISOString()) > dateKeyInTehran(new Date().toISOString())) {
    throw new Error('تاریخ بازرسی نمی‌تواند در آینده باشد.');
  }

  const historyRows = await query(
    'SELECT inspected_at, camera, gps, fire_extinguisher, lights FROM inspections WHERE vehicle_id = ?',
    [payload.vehicleId],
  );
  const history = historyRows.map((row) => ({
    inspectedAt: toIso(row.inspected_at),
    camera: row.camera,
    gps: row.gps,
    fireExtinguisher: row.fire_extinguisher,
    lights: row.lights,
  }));

  const state = eligibility(history, inspectedAt.toISOString());
  const reason = String(payload.reason || '').trim();
  if (state.reasonRequired && !reason) {
    throw new Error(
      state.kind === 'duplicate'
        ? 'برای این خودرو امروز بازرسی ثبت شده است؛ ثبت دوباره فقط با ذکر دلیل امکان‌پذیر است.'
        : 'بازرسی پیش از موعد فرا نرسیده است؛ ذکر دلیل الزامی است.',
    );
  }

  const vehicle = vehicles[0];
  const plateSnapshot = `${vehicle.plate_left} ${vehicle.plate_letter} ${vehicle.plate_right} — ایران ${vehicle.plate_region}`;
  const result = inspectionResult(payload);

  await run(
    `INSERT INTO inspections
      (id, vehicle_id, plate_snapshot, driver_snapshot, camera, gps, fire_extinguisher, lights,
       shift, recording_start, recording_end, inspected_at, inspector_id, inspector_name,
       type, reason, notes, result, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      payload.id,
      vehicle.id,
      plateSnapshot,
      vehicle.driver_name,
      payload.camera,
      payload.gps,
      payload.fireExtinguisher,
      payload.lights,
      payload.shift,
      toSqlDate(payload.recordingStart),
      toSqlDate(payload.recordingEnd),
      toSqlDateTime(inspectedAt.toISOString()),
      actor.id,
      actor.fullName,
      state.reasonRequired ? 'early' : 'regular',
      reason,
      payload.notes || '',
      result,
      toSqlDateTime(),
    ],
  );

  await addLog(
    actor,
    'inspection.create',
    `ثبت بازرسی ${state.reasonRequired ? 'فوق‌العاده' : 'دوره‌ای'} برای ${vehicle.driver_name} در شیفت ${
      payload.shift
    }${result === 'failed' ? ' — دارای تجهیز معیوب' : ' — همه تجهیزات سالم'}`,
    'inspection',
    payload.id,
  );
}

/* ── کاربران، نقش‌ها و تنظیمات ─────────────────────────────── */

export async function createUser(payload, passwordHash, actor) {
  const existing = await query('SELECT id FROM users WHERE username = ? LIMIT 1', [
    String(payload.username || '').trim().toLowerCase(),
  ]);
  if (existing.length > 0) throw new Error('این نام کاربری قبلاً ثبت شده است.');

  await run(
    `INSERT INTO users (id, username, password_hash, full_name, role_id, phone, active, created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [
      payload.id,
      String(payload.username).trim().toLowerCase(),
      passwordHash,
      payload.fullName,
      payload.roleId,
      payload.phone || '',
      bool(payload.active !== false),
      toSqlDateTime(),
    ],
  );

  await addLog(actor, 'user.create', `ایجاد حساب کاربری برای ${payload.fullName}`, 'user', payload.id);
}

export async function updateUserRecord(id, payload, passwordHash, actor) {
  const existing = await query('SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1', [
    String(payload.username || '').trim().toLowerCase(),
    id,
  ]);
  if (existing.length > 0) throw new Error('این نام کاربری قبلاً ثبت شده است.');

  if (passwordHash) {
    await run(
      `UPDATE users SET username = ?, password_hash = ?, full_name = ?, role_id = ?, phone = ?, active = ?
       WHERE id = ?`,
      [
        String(payload.username).trim().toLowerCase(),
        passwordHash,
        payload.fullName,
        payload.roleId,
        payload.phone || '',
        bool(payload.active !== false),
        id,
      ],
    );
  } else {
    await run(
      'UPDATE users SET username = ?, full_name = ?, role_id = ?, phone = ?, active = ? WHERE id = ?',
      [
        String(payload.username).trim().toLowerCase(),
        payload.fullName,
        payload.roleId,
        payload.phone || '',
        bool(payload.active !== false),
        id,
      ],
    );
  }

  await addLog(actor, 'user.update', `ویرایش حساب کاربری ${payload.fullName}`, 'user', id);
}

export async function setUserActive(id, active, actor) {
  const rows = await query('SELECT full_name FROM users WHERE id = ? LIMIT 1', [id]);
  if (rows.length === 0) throw new Error('کاربر یافت نشد.');
  await run('UPDATE users SET active = ? WHERE id = ?', [bool(active), id]);
  await addLog(
    actor,
    'user.update',
    `${active ? 'فعال' : 'غیرفعال'} کردن حساب کاربری ${rows[0].full_name}`,
    'user',
    id,
  );
}

export async function setRolePermission(roleId, permission, enabled, actor) {
  if (roleId === 'admin') throw new Error('دسترسی‌های نقش مدیر سامانه قابل تغییر نیست.');
  if (!ALL_PERMISSIONS.includes(permission)) throw new Error('مجوز نامعتبر است.');

  if (enabled) {
    await run('INSERT IGNORE INTO role_permissions (role_id, permission) VALUES (?,?)', [
      roleId,
      permission,
    ]);
  } else {
    await run('DELETE FROM role_permissions WHERE role_id = ? AND permission = ?', [
      roleId,
      permission,
    ]);
  }

  await addLog(
    actor,
    'role.update',
    `${enabled ? 'افزودن' : 'حذف'} دسترسی «${permission}» برای نقش ${roleId}`,
    'role',
    roleId,
  );
}

export async function saveSettings(payload, actor) {
  await run(
    `INSERT INTO app_settings (id, company_name, system_name, logo_data_url, logo_letter, primary_color, accent_color)
     VALUES (1,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE company_name = VALUES(company_name), system_name = VALUES(system_name),
       logo_data_url = VALUES(logo_data_url), logo_letter = VALUES(logo_letter),
       primary_color = VALUES(primary_color), accent_color = VALUES(accent_color)`,
    [
      payload.companyName || '',
      payload.systemName || '',
      payload.logoDataUrl || '',
      payload.logoLetter || 'چ',
      payload.primaryColor || '#0e2b4d',
      payload.accentColor || '#3d84c6',
    ],
  );

  await addLog(actor, 'settings.update', 'به‌روزرسانی تنظیمات ظاهری و هویت سازمانی سامانه', 'settings', 'app-settings');
}

export async function permissionsForRole(roleId) {
  const rows = await query('SELECT permission FROM role_permissions WHERE role_id = ?', [roleId]);
  return effectivePermissions(
    roleId,
    rows.map((row) => row.permission),
  );
}

export { DEFAULT_ROLE_PERMISSIONS };
