import crypto from 'node:crypto';
import { query, run, withTransaction } from './db.mjs';
import { verifyPassword } from './auth.mjs';
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, ROLE_IDS, effectivePermissions } from './permissions.mjs';
import { dateKeyInTehran, eligibility, inspectionResult } from './rules.mjs';
import { generateBarcodeToken } from './vehicle-barcode.mjs';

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

function toSqlTime(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  const match = text.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59 || Number(match[3] || 0) > 59) {
    throw new Error('ساعت ضبط معتبر نیست.');
  }
  return `${match[1]}:${match[2]}:${match[3] || '00'}`;
}

function bool(value) {
  return value ? 1 : 0;
}

/* ── نگاشت ردیف‌ها به شکل داده‌های سمت کاربر ───────────────── */

function mapVehicle(row) {
  return {
    id: row.id,
    /** شناسه بارکد اختصاصی خودرو؛ پس از ساخت هرگز تغییر نمی‌کند. */
    barcode: row.barcode_token || '',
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
    archivedAt: row.archived_at ? toIso(row.archived_at) : null,
  };
}

/** متن یکسان پلاک برای گزارش‌ها و برچسب بارکد. */
export function vehiclePlateText(row) {
  const text = `${row.plate_left || ''} ${row.plate_letter || ''} ${row.plate_right || ''} — ایران ${row.plate_region || ''}`;
  return text.replace(/[ \t]+/g, ' ').trim();
}

/** شناسه بارکد یکتا؛ اگر تصادفاً تکراری شد، دوباره ساخته می‌شود. */
async function uniqueBarcodeToken() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = generateBarcodeToken();
    const rows = await query('SELECT id FROM vehicles WHERE barcode_token = ? LIMIT 1', [token]);
    if (rows.length === 0) return token;
  }
  throw new Error('ساخت شناسه بارکد خودرو انجام نشد؛ دوباره تلاش کنید.');
}

/** اطلاعات لازم برای ساخت تصویر و برچسب بارکد یک خودرو. */
export async function vehicleBarcodeInfo(id) {
  const rows = await query(
    `SELECT id, barcode_token, plate_left, plate_letter, plate_right, plate_region,
       driver_name, archived_at
     FROM vehicles WHERE id = ? LIMIT 1`,
    [String(id || '')],
  );
  if (!rows[0]) return null;
  return {
    id: rows[0].id,
    barcode: rows[0].barcode_token || '',
    plateText: vehiclePlateText(rows[0]),
    driverName: rows[0].driver_name || '',
    archived: Boolean(rows[0].archived_at),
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
    recordingStartTime: row.recording_start_time ? String(row.recording_start_time).slice(0, 8) : '',
    recordingEnd: row.recording_end,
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

function mapUser(row) {
  return {
    id: row.id,
    username: row.username,
    email: row.email || '',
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
      themeMode: 'light',
      density: 'comfortable',
      seoTitle: '',
      seoDescription: 'سامانه پایش ناوگان و مدیریت بازرسی خودروها - شرکت کالا رسان چاپار',
      seoKeywords: 'مدیریت ناوگان، بازرسی خودرو، حمل و نقل چاپار',
      canonicalUrl: 'https://chaparcheck.me/',
      seoImageUrl: '',
    };
  }
  return {
    companyName: row.company_name,
    systemName: row.system_name,
    logoDataUrl: row.logo_data_url || '',
    logoLetter: row.logo_letter || 'چ',
    primaryColor: row.primary_color || '#0e2b4d',
    accentColor: row.accent_color || '#3d84c6',
    themeMode: row.theme_mode === 'dark' || row.theme_mode === 'auto' ? row.theme_mode : 'light',
    density: row.density === 'compact' ? 'compact' : 'comfortable',
    seoTitle: row.seo_title ?? '',
    seoDescription: row.seo_description ?? '',
    seoKeywords: row.seo_keywords ?? '',
    canonicalUrl: row.canonical_url ?? 'https://chaparcheck.me/',
    seoImageUrl: row.seo_image_url ?? '',
  };
}

/* ── خواندن داده‌ها ─────────────────────────────────────────── */

function permissionsFromRows(rows) {
  const stored = Object.fromEntries(ROLE_IDS.map((roleId) => [roleId, []]));
  rows.forEach((row) => {
    if (stored[row.role_id]) stored[row.role_id].push(row.permission);
  });
  return Object.fromEntries(
    ROLE_IDS.map((roleId) => [roleId, effectivePermissions(roleId, stored[roleId])]),
  );
}

export async function loadPermissions() {
  const rows = await query('SELECT role_id, permission FROM role_permissions');
  return permissionsFromRows(rows);
}

export async function getBootstrap() {
  const [vehicleRows, inspectionRows, userRows, logRows, permissionRows, settingsRows] =
    await Promise.all([
      query('SELECT * FROM vehicles ORDER BY created_at DESC'),
      query(`SELECT * FROM inspections WHERE deleted_at IS NULL ORDER BY inspected_at DESC LIMIT ${INSPECTION_LIMIT}`),
      query('SELECT * FROM users ORDER BY created_at ASC'),
      query(`SELECT * FROM activity_logs ORDER BY at DESC LIMIT ${LOG_LIMIT}`),
      query('SELECT role_id, permission FROM role_permissions'),
      query('SELECT * FROM app_settings WHERE id = 1'),
    ]);

  return {
    version: 1,
    vehicles: vehicleRows.map(mapVehicle),
    inspections: inspectionRows.map(mapInspection),
    users: userRows.map(mapUser),
    logs: logRows.map(mapLog),
    permissions: permissionsFromRows(permissionRows),
    settings: mapSettings(settingsRows[0]),
  };
}

/** حراست داده‌های عملیاتی را فقط از API اختصاصی خود می‌گیرد؛ این bootstrap عمومی خالی می‌ماند. */
export async function getGuardBootstrap(userId) {
  const [userRows, permissionRows, settingsRows] = await Promise.all([
    query('SELECT * FROM users WHERE id = ? LIMIT 1', [userId]),
    query('SELECT role_id, permission FROM role_permissions'),
    query('SELECT * FROM app_settings WHERE id = 1'),
  ]);
  return {
    version: 1,
    vehicles: [],
    inspections: [],
    users: userRows.map(mapUser),
    logs: [],
    permissions: permissionsFromRows(permissionRows),
    settings: mapSettings(settingsRows[0]),
  };
}

/** ورود با ایمیل یا نام کاربری — هر دو پشتیبانی می‌شوند. */
export async function findUserByIdentifier(identifier) {
  const value = String(identifier || '').trim().toLowerCase();
  if (!value) return null;
  const rows = await query('SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1', [
    value,
    value,
  ]);
  return rows[0] ? { row: rows[0], user: mapUser(rows[0]) } : null;
}

/** برای بررسی فعال بودن حساب در هر درخواست؛ لغو دسترسی فوری اعمال می‌شود. */
export async function findUserById(id) {
  const rows = await query(
    'SELECT id, role_id, full_name, active FROM users WHERE id = ? LIMIT 1',
    [String(id || '')],
  );
  if (!rows[0]) return null;
  return {
    id: rows[0].id,
    roleId: rows[0].role_id,
    fullName: rows[0].full_name,
    active: Boolean(rows[0].active),
  };
}

export async function verifyCurrentPassword(userId, password) {
  const rows = await query('SELECT password_hash FROM users WHERE id = ? LIMIT 1', [String(userId || '')]);
  return Boolean(rows[0] && verifyPassword(password, rows[0].password_hash));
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
    'SELECT id FROM vehicles WHERE plate_left = ? AND plate_letter = ? AND plate_right = ? AND plate_region = ? AND archived_at IS NULL LIMIT 1',
    [plate.left, plate.letter, plate.right, plate.region],
  );
  if (duplicate.length > 0) {
    throw new Error('خودرویی با این پلاک در سامانه ثبت شده است.');
  }

  const barcode = await uniqueBarcodeToken();

  await run(
    `INSERT INTO vehicles
      (id, plate_left, plate_letter, plate_right, plate_region, driver_name, owner_name,
       camera_asset, gps_asset, active, notes, created_at, created_by, barcode_token)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      payload.id,
      plate.left,
      plate.letter,
      plate.right,
      plate.region,
      payload.driverName,
      payload.ownerName,
      payload.cameraAsset,
      payload.gpsAsset || '',
      bool(payload.active !== false),
      payload.notes || '',
      toSqlDateTime(),
      actor.fullName,
      barcode,
    ],
  );

  await addLog(
    actor,
    'vehicle.create',
    `ثبت خودرو جدید به نام راننده ${payload.driverName} با بارکد اختصاصی ${barcode}`,
    'vehicle',
    payload.id,
  );
}

export async function updateVehicleRecord(id, payload, actor) {
  const plate = payload.plate || {};
  const duplicate = await query(
    'SELECT id FROM vehicles WHERE plate_left = ? AND plate_letter = ? AND plate_right = ? AND plate_region = ? AND id <> ? AND archived_at IS NULL LIMIT 1',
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
      payload.gpsAsset || '',
      bool(payload.active !== false),
      payload.notes || '',
      id,
    ],
  );

  await addLog(actor, 'vehicle.update', `ویرایش اطلاعات خودرو ${payload.driverName}`, 'vehicle', id);
}

/**
 * بایگانی خودرو (حذف از فهرست کاری).
 * رکورد خودرو و همه سوابق بازرسی آن برای همیشه حفظ می‌شوند.
 */
export async function archiveVehicle(id, actor) {
  const rows = await query('SELECT driver_name, plate_left, plate_letter, plate_right FROM vehicles WHERE id = ? LIMIT 1', [id]);
  if (rows.length === 0) throw new Error('خودرو یافت نشد.');
  const row = rows[0];

  await run('UPDATE vehicles SET active = 0, archived_at = ? WHERE id = ?', [toSqlDateTime(), id]);

  await addLog(
    actor,
    'vehicle.archive',
    `بایگانی خودرو ${row.plate_left} ${row.plate_letter} ${row.plate_right} به نام ${row.driver_name} — سوابق بازرسی حفظ شد`,
    'vehicle',
    id,
  );
}

/** بازگرداندن خودرو از بایگانی به فهرست کاری. */
export async function restoreVehicle(id, actor) {
  const rows = await query('SELECT driver_name FROM vehicles WHERE id = ? LIMIT 1', [id]);
  if (rows.length === 0) throw new Error('خودرو یافت نشد.');

  await run('UPDATE vehicles SET active = 1, archived_at = NULL WHERE id = ?', [id]);

  await addLog(
    actor,
    'vehicle.update',
    `بازگرداندن خودرو ${rows[0].driver_name} از بایگانی به فهرست ناوگان`,
    'vehicle',
    id,
  );
}

/* ── بازرسی‌ها ──────────────────────────────────────────────── */

const STATUS_VALUES = ['ok', 'faulty', 'missing', 'na'];

export async function createInspection(payload, actor, { suppressActivityLog = false, auditReason = '' } = {}) {
  const vehicles = await query('SELECT * FROM vehicles WHERE id = ? LIMIT 1', [payload.vehicleId]);
  if (vehicles.length === 0) throw new Error('خودرو انتخاب نشده است.');

  const keys = ['camera', 'fireExtinguisher', 'lights'];
  keys.forEach((key) => {
    if (!STATUS_VALUES.includes(payload[key])) {
      throw new Error('وضعیت تجهیزات باید مشخص شود.');
    }
  });
  if (!['A', 'B', 'C'].includes(payload.shift)) throw new Error('شیفت کاری نامعتبر است.');
  if (!payload.recordingStart || !payload.recordingEnd) {
    throw new Error('تاریخ شروع و پایان ضبط دوربین الزامی است.');
  }
  const recordingStartTime = toSqlTime(payload.recordingStartTime);
  const recordingEndTime = toSqlTime(payload.recordingEndTime);
  if (Boolean(recordingStartTime) !== Boolean(recordingEndTime)) {
    throw new Error('ساعت شروع و پایان ضبط باید هر دو وارد شوند یا هر دو خالی باشند.');
  }
  if (toSqlDate(payload.recordingStart) > toSqlDate(payload.recordingEnd) ||
      (toSqlDate(payload.recordingStart) === toSqlDate(payload.recordingEnd) && recordingStartTime && recordingStartTime > recordingEndTime)) {
    throw new Error('زمان شروع ضبط نمی‌تواند بعد از زمان پایان باشد.');
  }

  const inspectedAt = payload.inspectedAt ? new Date(payload.inspectedAt) : new Date();
  if (Number.isNaN(inspectedAt.getTime())) throw new Error('تاریخ بازرسی نامعتبر است.');
  if (dateKeyInTehran(inspectedAt.toISOString()) > dateKeyInTehran(new Date().toISOString())) {
    throw new Error('تاریخ بازرسی نمی‌تواند در آینده باشد.');
  }

  const historyRows = await query(
    'SELECT inspected_at, camera, gps, fire_extinguisher, lights FROM inspections WHERE vehicle_id = ? AND deleted_at IS NULL',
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

  const created = await withTransaction(async (tx) => {
    await tx.run(
      `INSERT INTO inspections
        (id, vehicle_id, plate_snapshot, driver_snapshot, camera, gps, fire_extinguisher, lights,
         shift, recording_start, recording_start_time, recording_end, recording_end_time,
         inspected_at, inspector_id, inspector_name, type, reason, notes, result, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        payload.id,
        vehicle.id,
        plateSnapshot,
        vehicle.driver_name,
        payload.camera,
        'na',
        payload.fireExtinguisher,
        payload.lights,
        payload.shift,
        toSqlDate(payload.recordingStart),
        recordingStartTime,
        toSqlDate(payload.recordingEnd),
        recordingEndTime,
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
    const rows = await tx.query('SELECT * FROM inspections WHERE id = ? LIMIT 1', [payload.id]);
    const inspection = mapInspection(rows[0]);
    const auditText = String(auditReason || '').trim().slice(0, 2000);
    if (auditText) {
      await tx.run(
        `INSERT INTO admin_audit_logs
          (id, actor_id, actor_name, operation, entity_type, entity_id, before_data, after_data, reason, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [crypto.randomUUID(), actor.id, actor.fullName, 'create', 'inspection', String(payload.id), null,
          JSON.stringify(inspection), auditText, toSqlDateTime()],
      );
    }
    return inspection;
  });
  if (!suppressActivityLog) {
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
  return created;
}

/* ── کاربران، نقش‌ها و تنظیمات ─────────────────────────────── */

export async function createUser(payload, passwordHash, actor) {
  const username = String(payload.username || '').trim().toLowerCase();
  const email = String(payload.email || '').trim().toLowerCase();
  const existing = email
    ? await query('SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1', [username, email])
    : await query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
  if (existing.length > 0) throw new Error('این نام کاربری یا ایمیل قبلاً ثبت شده است.');

  await run(
    `INSERT INTO users (id, username, email, password_hash, full_name, role_id, phone, active, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [
      payload.id,
      username,
      email,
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
  const username = String(payload.username || '').trim().toLowerCase();
  const email = String(payload.email || '').trim().toLowerCase();
  const existing = email
    ? await query('SELECT id FROM users WHERE (username = ? OR email = ?) AND id <> ? LIMIT 1', [
        username,
        email,
        id,
      ])
    : await query('SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1', [username, id]);
  if (existing.length > 0) throw new Error('این نام کاربری یا ایمیل قبلاً ثبت شده است.');

  if (passwordHash) {
    await run(
      `UPDATE users SET username = ?, email = ?, password_hash = ?, full_name = ?, role_id = ?, phone = ?, active = ?
       WHERE id = ?`,
      [
        username,
        email,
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
      'UPDATE users SET username = ?, email = ?, full_name = ?, role_id = ?, phone = ?, active = ? WHERE id = ?',
      [
        username,
        email,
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
  if (!ROLE_IDS.includes(roleId)) throw new Error('نقش نامعتبر است.');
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
    `INSERT INTO app_settings
       (id, company_name, system_name, logo_data_url, logo_letter, primary_color, accent_color, theme_mode, density,
        seo_title, seo_description, seo_keywords, canonical_url, seo_image_url)
     VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE company_name = VALUES(company_name), system_name = VALUES(system_name),
       logo_data_url = VALUES(logo_data_url), logo_letter = VALUES(logo_letter),
       primary_color = VALUES(primary_color), accent_color = VALUES(accent_color),
       theme_mode = VALUES(theme_mode), density = VALUES(density),
       seo_title = VALUES(seo_title), seo_description = VALUES(seo_description),
       seo_keywords = VALUES(seo_keywords), canonical_url = VALUES(canonical_url),
       seo_image_url = VALUES(seo_image_url)`,
    [
      payload.companyName || '',
      payload.systemName || '',
      payload.logoDataUrl || '',
      payload.logoLetter || 'چ',
      payload.primaryColor || '#0e2b4d',
      payload.accentColor || '#3d84c6',
      ['light', 'dark', 'auto'].includes(payload.themeMode) ? payload.themeMode : 'light',
      payload.density === 'compact' ? 'compact' : 'comfortable',
      String(payload.seoTitle || '').slice(0, 180),
      String(payload.seoDescription || '').slice(0, 320),
      String(payload.seoKeywords || '').slice(0, 500),
      String(payload.canonicalUrl ?? 'https://chaparcheck.me/').slice(0, 512),
      String(payload.seoImageUrl || '').slice(0, 1000),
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
