import 'dotenv/config';
import fs from 'node:fs';
import { createDatabaseIfMissing, query, run, DB_NAME } from './db.mjs';
import { hashPassword } from './auth.mjs';
import { DEFAULT_ROLE_PERMISSIONS } from './permissions.mjs';
import { passwordIssues } from './security.mjs';

const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin1234';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ADMIN_NAME = process.env.ADMIN_NAME || 'مدیر سامانه';

function nowSql() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

/** ستون را اگر نبود اضافه می‌کند تا دیتابیس‌های قبلی هم به‌روز شوند. */
async function ensureColumn(table, column, definition) {
  try {
    await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`→ ستون ${table}.${column} اضافه شد.`);
  } catch (error) {
    if (!/duplicate column/i.test(String(error?.message || ''))) throw error;
  }
}

async function main() {
  console.log(`→ ساخت دیتابیس «${DB_NAME}» در صورت نبود…`);
  await createDatabaseIfMissing();

  console.log('→ ساخت جداول…');
  const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  const cleaned = schema
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  const statements = cleaned
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await run(statement);
  }

  console.log('→ به‌روزرسانی ساختار دیتابیس‌های قبلی…');
  await ensureColumn('users', 'email', "VARCHAR(160) NOT NULL DEFAULT ''");
  await ensureColumn('app_settings', 'theme_mode', "VARCHAR(8) NOT NULL DEFAULT 'light'");
  await ensureColumn('app_settings', 'density', "VARCHAR(12) NOT NULL DEFAULT 'comfortable'");

  console.log('→ تنظیمات پیش‌فرض…');
  const settings = await query('SELECT id FROM app_settings WHERE id = 1');
  if (settings.length === 0) {
    await run(
      'INSERT INTO app_settings (id, company_name, system_name, logo_letter, theme_mode, density) VALUES (1,?,?,?,?,?)',
      ['شرکت کالا رسان چاپار', 'سامانه پایش ناوگان', 'چ', 'light', 'comfortable'],
    );
  }

  console.log('→ دسترسی نقش‌ها…');
  for (const [roleId, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    for (const permission of permissions) {
      await run('INSERT IGNORE INTO role_permissions (role_id, permission) VALUES (?,?)', [
        roleId,
        permission,
      ]);
    }
  }

  const users = await query('SELECT id FROM users LIMIT 1');
  if (users.length === 0) {
    const issues = passwordIssues(ADMIN_PASSWORD);
    if (issues.length > 0) {
      console.warn(`⚠ گذرواژه مدیر ضعیف است (${issues.join('، ')}). پیش از استفاده واقعی آن را عوض کنید.`);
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
    console.log(`→ کاربر مدیر ساخته شد: ${ADMIN_USERNAME} / ${ADMIN_PASSWORD}`);
  } else {
    console.log('→ کاربران موجود بودند؛ تغییری داده نشد.');
  }

  console.log('✔ دیتابیس آماده است. حالا «npm run server» را اجرا کنید.');
  process.exit(0);
}

main().catch((error) => {
  console.error('✖ خطا در راه‌اندازی دیتابیس:', error.message);
  console.error(
    '  بررسی کنید MySQL در حال اجرا باشد و نام کاربری/گذرواژه در فایل .env درست باشد.',
  );
  process.exit(1);
});
