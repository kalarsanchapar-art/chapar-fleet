import 'dotenv/config';
import fs from 'node:fs';
import { createDatabaseIfMissing, exec, query, run, DB_NAME } from './db.mjs';
import { hashPassword } from './auth.mjs';
import { DEFAULT_ROLE_PERMISSIONS } from './permissions.mjs';
import { passwordIssues } from './security.mjs';

/* ─────────────────────────────────────────────────────────────
   ساخت و به‌روزرسانی خودکار ساختار دیتابیس
   این کار هم موقع «npm run db:setup» و هم موقع روشن‌شدن سرور
   اجرا می‌شود تا نیازی به یادآوری دستور نباشد و خطاهای
   «جدول/ستون وجود ندارد» پیش نیاید.
   ───────────────────────────────────────────────────────────── */

const ADMIN_USERNAME = String(process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin1234';
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ADMIN_NAME = process.env.ADMIN_NAME || 'مدیر سامانه';

const COLUMNS = [
  ['users', 'email', "VARCHAR(160) NOT NULL DEFAULT ''"],
  ['app_settings', 'theme_mode', "VARCHAR(8) NOT NULL DEFAULT 'light'"],
  ['app_settings', 'density', "VARCHAR(12) NOT NULL DEFAULT 'comfortable'"],
  ['app_settings', 'seo_title', "VARCHAR(180) NOT NULL DEFAULT ''"],
  ['app_settings', 'seo_description', "VARCHAR(320) NOT NULL DEFAULT ''"],
  ['app_settings', 'seo_keywords', "VARCHAR(500) NOT NULL DEFAULT ''"],
  ['app_settings', 'canonical_url', "VARCHAR(512) NOT NULL DEFAULT 'https://chaparcheck.me/'"],
  ['app_settings', 'seo_image_url', "VARCHAR(1000) NOT NULL DEFAULT ''"],
  // بایگانی خودرو و بازرسی: حذف فیزیکی نمی‌شود تا سوابق قبلی حفظ شوند.
  ['vehicles', 'archived_at', 'DATETIME NULL'],
  ['inspections', 'deleted_at', 'DATETIME NULL'],
  ['inspections', 'deleted_by_id', 'VARCHAR(64) NULL'],
  ['inspections', 'deleted_by_name', 'VARCHAR(160) NULL'],
  ['inspections', 'recording_start_time', 'TIME NULL'],
  ['inspections', 'recording_end_time', 'TIME NULL'],
  // اطلاعات افزایشی حراست؛ رکوردهای قدیمی با مقادیر پیش‌فرض و بدون حذف داده حفظ می‌شوند.
  ['security_gate_events', 'shift_id', 'VARCHAR(64) NULL'],
  ['security_gate_events', 'source', "VARCHAR(120) NOT NULL DEFAULT ''"],
  ['security_gate_events', 'destination', "VARCHAR(120) NOT NULL DEFAULT ''"],
  ['security_gate_events', 'route', "VARCHAR(200) NOT NULL DEFAULT ''"],
  ['security_gate_events', 'xray_status', "VARCHAR(16) NOT NULL DEFAULT 'pending'"],
];

function nowSql() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function schemaStatements() {
  const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  return schema
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

async function ensureColumn(table, column, definition) {
  try {
    await exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
  } catch (error) {
    if (/duplicate column/i.test(String(error?.message || ''))) return false;
    throw error;
  }
}

/** ساخت جداول، افزودن ستون‌های تازه، تنظیمات پیش‌فرض و کاربر مدیر. */
export async function ensureSchema({ log = () => undefined } = {}) {
  log(`بررسی دیتابیس «${DB_NAME}»…`);
  await createDatabaseIfMissing();

  for (const statement of schemaStatements()) {
    await exec(statement);
  }

  for (const [table, column, definition] of COLUMNS) {
    if (await ensureColumn(table, column, definition)) {
      log(`ستون ${table}.${column} اضافه شد.`);
    }
  }

  const settings = await query('SELECT id FROM app_settings WHERE id = 1');
  if (settings.length === 0) {
    await run(
      'INSERT INTO app_settings (id, company_name, system_name, logo_letter, theme_mode, density) VALUES (1,?,?,?,?,?)',
      ['شرکت کالا رسان چاپار', 'سامانه پایش ناوگان', 'چ', 'light', 'comfortable'],
    );
    log('تنظیمات پیش‌فرض ساخته شد.');
  }

  for (const [roleId, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    for (const permission of permissions) {
      await run('INSERT IGNORE INTO role_permissions (role_id, permission) VALUES (?,?)', [
        roleId,
        permission,
      ]);
    }
  }

  const now = nowSql();
  const lineCount = await query('SELECT id FROM security_lines LIMIT 1');
  if (lineCount.length === 0) {
    await run(
      `INSERT INTO security_lines (id, name, division, active, created_by_id, created_by_name, created_at)
       VALUES (?,?,?,?,?,?,?),(?,?,?,?,?,?,?)`,
      ['line-main', 'گیت اصلی', 'ورودی اصلی', 1, 'system', 'سامانه', now,
       'line-loading', 'محوطه بارگیری', 'بارگیری', 1, 'system', 'سامانه', now],
    );
    log('خطوط پیش‌فرض حراست ساخته شد.');
  }
  const shiftCount = await query('SELECT id FROM security_shifts LIMIT 1');
  if (shiftCount.length === 0) {
    await run(
      `INSERT INTO security_shifts (id, name, start_time, end_time, active, created_at)
       VALUES (?,?,?,?,?,?),(?,?,?,?,?,?),(?,?,?,?,?,?)`,
      ['shift-morning', 'صبح', '06:00', '14:00', 1, now,
       'shift-evening', 'عصر', '14:00', '22:00', 1, now,
       'shift-night', 'شب', '22:00', '06:00', 1, now],
    );
    log('شیفت‌های پیش‌فرض حراست ساخته شد.');
  }

  const users = await query('SELECT id FROM users LIMIT 1');
  if (users.length === 0) {
    const issues = passwordIssues(ADMIN_PASSWORD);
    if (issues.length > 0) {
      log(`⚠ گذرواژه مدیر ضعیف است (${issues.join('، ')}). پیش از استفاده واقعی آن را عوض کنید.`);
    }
    await run(
      `INSERT INTO users (id, username, email, password_hash, full_name, role_id, phone, active, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        'usr-admin',
        ADMIN_USERNAME,
        ADMIN_EMAIL,
        hashPassword(ADMIN_PASSWORD),
        ADMIN_NAME,
        'admin',
        '',
        1,
        nowSql(),
      ],
    );
    log(`کاربر مدیر ساخته شد: ${ADMIN_USERNAME}`);
  }

  return true;
}

const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNRESET',
  'PROTOCOL_CONNECTION_LOST',
  'ER_ACCESS_DENIED_ERROR',
  'ER_DBACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
]);

/** پیام فارسی و قابل‌فهم برای خطاهای دیتابیس. */
export function databaseHint(error) {
  const code = String(error?.code || '');

  if (CONNECTION_CODES.has(code)) {
    if (code === 'ER_ACCESS_DENIED_ERROR') return 'نام کاربری یا گذرواژه MySQL در فایل .env نادرست است.';
    if (code === 'ER_DBACCESS_DENIED_ERROR') return 'کاربر MySQL اجازه دسترسی به این دیتابیس را ندارد.';
    if (code === 'ER_BAD_DB_ERROR') return 'دیتابیس با این نام وجود ندارد؛ «npm run db:setup» را اجرا کنید.';
    return 'MySQL در حال اجرا نیست یا DB_HOST و DB_PORT در .env درست نیستند.';
  }

  if (code === 'ER_NO_SUCH_TABLE' || code === 'ER_BAD_FIELD_ERROR') {
    return 'ساختار دیتابیس به‌روز نیست؛ سرور را دوباره اجرا کنید یا «npm run db:setup» را بزنید.';
  }

  if (code === 'ER_TABLEACCESS_DENIED_ERROR') {
    return 'کاربر MySQL اجازه ساخت یا تغییر جدول‌ها را ندارد؛ DB_AUTO_SCHEMA را خاموش کنید و ساختار را دستی بسازید.';
  }

  return 'خطای دیتابیس رخ داد؛ جزئیات دقیق در پنجره سرور (ترمینال) دیده می‌شود.';
}
