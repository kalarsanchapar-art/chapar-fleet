import crypto from 'node:crypto';
import { query, run, withTransaction } from './db.mjs';
import { addLog, toIso, toSqlDateTime } from './repository.mjs';
import {
  GUEST_PLATE_DUPLICATE_MESSAGE,
  GUEST_PLATE_INVALID_MESSAGE,
  normalizeGuestPlate,
} from './guest-plate.mjs';

/* ─────────────────────────────────────────────────────────────
   ماژول «ثبت ورود مهمان»
   هر مراجعه یک رکورد مستقل در جدول guest_visits است. زمان ورود و
   خروج همیشه از ساعت سرور گرفته می‌شود و ورودی مهمان یا کاربر در آن
   نقشی ندارد. سوابق قبلی هیچ‌گاه حذف نمی‌شوند.
   ───────────────────────────────────────────────────────────── */

/** اختلاف ساعت تهران با UTC (از ۱۴۰۱ ساعت تابستانی اعمال نمی‌شود). */
const TEHRAN_OFFSET_MINUTES = 210;

const ORDER_BY = {
  entry_desc: 'entry_at DESC, id DESC',
  entry_asc: 'entry_at ASC, id ASC',
  name: 'full_name ASC, entry_at DESC',
  duration: 'TIMESTAMPDIFF(MINUTE, entry_at, COALESCE(exit_at, UTC_TIMESTAMP())) DESC, entry_at DESC',
};

/** شروع روز به وقت تهران، به شکل زمان UTC برای مقایسه با ستون‌های DATETIME. */
function tehranDayStart(dateKey) {
  const text = String(dateKey || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const midnightUtc = Date.parse(`${text}T00:00:00.000Z`);
  if (Number.isNaN(midnightUtc)) return null;
  return new Date(midnightUtc - TEHRAN_OFFSET_MINUTES * 60 * 1000);
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

const mapVisit = (row) => {
  const entryAt = toIso(row.entry_at);
  const exitAt = row.exit_at ? toIso(row.exit_at) : null;
  const durationMinutes =
    exitAt && entryAt
      ? Math.max(0, Math.round((new Date(exitAt).getTime() - new Date(entryAt).getTime()) / 60000))
      : null;
  return {
    id: row.id,
    fullName: row.full_name,
    plate: {
      left: row.plate_left || '',
      letter: row.plate_letter || '',
      right: row.plate_right || '',
      region: row.plate_region || '',
    },
    plateText: row.plate_text || '',
    entryAt,
    exitAt,
    status: exitAt ? 'exited' : 'inside',
    durationMinutes,
    exitByName: row.exit_by_name || '',
    createdAt: toIso(row.created_at),
  };
};

/** اطلاعات عمومی صفحه ثبت مهمان؛ فقط برند سامانه و ساعت سرور. */
export async function getPublicGuestInfo() {
  const rows = await query(
    'SELECT company_name, system_name, logo_letter, logo_data_url FROM app_settings WHERE id = 1',
  );
  const row = rows[0] || {};
  return {
    serverTime: new Date().toISOString(),
    timeZone: 'Asia/Tehran',
    companyName: row.company_name || 'شرکت کالا رسان چاپار',
    systemName: row.system_name || 'سامانه پایش ناوگان',
    logoLetter: row.logo_letter || 'چ',
    logoDataUrl: row.logo_data_url || '',
  };
}

/**
 * ثبت ورود مهمان — بدون حساب کاربری و بدون هیچ دسترسی داخلی.
 * پلاکی که خودروی آن هنوز داخل مجموعه است دوباره پذیرفته نمی‌شود.
 */
export async function createGuestVisit({ fullName, plate }) {
  const name = String(fullName || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (name.length < 3) throw new Error('نام و نام خانوادگی را کامل وارد کنید.');
  if (!/[\p{L}]/u.test(name)) throw new Error('نام و نام خانوادگی را با حروف وارد کنید.');

  const normalized = normalizeGuestPlate(plate);
  if (!normalized.valid) throw new Error(GUEST_PLATE_INVALID_MESSAGE);

  const id = crypto.randomUUID();
  const entryAt = toSqlDateTime(new Date().toISOString());

  try {
    await withTransaction(async (tx) => {
      const open = await tx.query(
        'SELECT id FROM guest_visits WHERE open_plate = ? LIMIT 1 FOR UPDATE',
        [normalized.key],
      );
      if (open.length > 0) throw new Error(GUEST_PLATE_DUPLICATE_MESSAGE);
      await tx.run(
        `INSERT INTO guest_visits
          (id, full_name, plate_key, plate_text, plate_left, plate_letter, plate_right, plate_region,
           entry_at, exit_at, exit_by_id, exit_by_name, source, open_plate, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,'guest',?,?)`,
        [
          id,
          name,
          normalized.key,
          normalized.text,
          normalized.left,
          normalized.letter,
          normalized.right,
          normalized.region,
          entryAt,
          normalized.key,
          entryAt,
        ],
      );
    });
  } catch (error) {
    if (/ER_DUP_ENTRY|duplicate entry/i.test(`${error?.code || ''} ${error?.message || ''}`)) {
      throw new Error(GUEST_PLATE_DUPLICATE_MESSAGE);
    }
    throw error;
  }

  await addLog(
    { id: 'system', fullName: 'سامانه' },
    'guest.entry',
    `ثبت ورود مهمان ${name} با پلاک ${normalized.text}`,
    'guest',
    id,
  );

  return getGuestVisit(id);
}

export async function getGuestVisit(id) {
  const rows = await query('SELECT * FROM guest_visits WHERE id = ? LIMIT 1', [String(id || '')]);
  return rows[0] ? mapVisit(rows[0]) : null;
}

/** فهرست و گزارش ورود و خروج مهمانان (فقط برای کاربران دارای مجوز). */
export async function listGuestVisits(filters = {}) {
  const conditions = [];
  const params = [];

  const name = String(filters.name || '').replace(/\s+/g, ' ').trim();
  if (name) {
    conditions.push('full_name LIKE ?');
    params.push(`%${name}%`);
  }

  const plate = String(filters.plate || '').trim();
  if (plate) {
    const normalized = normalizeGuestPlate(plate);
    conditions.push('plate_key LIKE ?');
    params.push(`%${String(normalized.key || plate).toLowerCase()}%`);
  }

  if (filters.status === 'inside') conditions.push('exit_at IS NULL');
  else if (filters.status === 'exited') conditions.push('exit_at IS NOT NULL');

  const addRange = (column, fromKey, toKey) => {
    const from = tehranDayStart(fromKey);
    if (from) {
      conditions.push(`${column} >= ?`);
      params.push(toSqlDateTime(from.toISOString()));
    }
    const to = tehranDayStart(toKey);
    if (to) {
      conditions.push(`${column} < ?`);
      params.push(toSqlDateTime(addDays(to, 1).toISOString()));
    }
  };
  addRange('entry_at', filters.entryFrom, filters.entryTo);
  addRange('exit_at', filters.exitFrom, filters.exitTo);

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const page = Math.max(1, Math.min(100000, Number(filters.page) || 1));
  const pageSize = Math.max(1, Math.min(200, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;
  const order = ORDER_BY[filters.sort] || ORDER_BY.entry_desc;

  const [countRows, insideRows, visitRows] = await Promise.all([
    query(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN exit_at IS NULL THEN 0 ELSE 1 END) AS exited
       FROM guest_visits ${where}`,
      params,
    ),
    query('SELECT COUNT(*) AS total FROM guest_visits WHERE exit_at IS NULL'),
    query(`SELECT * FROM guest_visits ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [
      ...params,
      pageSize,
      offset,
    ]),
  ]);

  const total = Number(countRows[0]?.total || 0);
  const exited = Number(countRows[0]?.exited || 0);
  const insideCount = Number(insideRows[0]?.total || 0);

  return {
    visits: visitRows.map(mapVisit),
    total,
    page,
    pageSize,
    stats: {
      /** خودروهای مهمانی که همین حالا داخل مجموعه هستند */
      insideCount,
      /** ورودهای ثبت‌شده در بازه و فیلترهای انتخاب‌شده */
      entriesInRange: total,
      /** خروج‌های ثبت‌شده در همان بازه */
      exitsInRange: exited,
    },
  };
}

/**
 * ثبت خروج خودروی مهمان.
 * زمان خروج فقط از سرور گرفته می‌شود و ثبت دوباره خروج ممکن نیست؛
 * پس از خروج، همان پلاک در مراجعه بعدی می‌تواند دوباره ثبت ورود کند.
 */
export async function registerGuestExit(id, actor) {
  const rows = await query('SELECT * FROM guest_visits WHERE id = ? LIMIT 1', [String(id || '')]);
  const row = rows[0];
  if (!row) throw new Error('رکورد ورود مهمان یافت نشد.');
  if (row.exit_at) throw new Error('خروج این خودرو قبلاً ثبت شده است.');

  const exitAt = toSqlDateTime(new Date().toISOString());
  const result = await run(
    `UPDATE guest_visits
        SET exit_at = ?, exit_by_id = ?, exit_by_name = ?, open_plate = NULL
      WHERE id = ? AND exit_at IS NULL`,
    [exitAt, actor.id, actor.fullName, row.id],
  );
  if (!result.affectedRows) throw new Error('خروج این خودرو قبلاً ثبت شده است.');

  await addLog(
    actor,
    'guest.exit',
    `ثبت خروج خودروی مهمان ${row.full_name} با پلاک ${row.plate_text}`,
    'guest',
    row.id,
  );

  return getGuestVisit(row.id);
}
