import mysql from 'mysql2/promise';
import 'dotenv/config';

const useSsl = String(process.env.DB_SSL || '0') === '1';

const baseConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  charset: 'utf8mb4',
  timezone: 'Z',
  dateStrings: true,
  waitForConnections: true,
  connectionLimit: 5,
  connectTimeout: 5000,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
};

export const DB_NAME = process.env.DB_NAME || 'chapar';

export const poolConfig = { ...baseConfig, database: DB_NAME };

let pool = null;

export function getPool() {
  if (!pool) pool = mysql.createPool(poolConfig);
  return pool;
}

/** SELECT — آرایه‌ای از ردیف‌ها برمی‌گرداند. */
export async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

/** INSERT / UPDATE / DELETE — نتیجه اجرای دستور. */
export async function run(sql, params = []) {
  const [result] = await getPool().execute(sql, params);
  return result;
}

/**
 * اجرای دستور ساختاری (CREATE/ALTER) با پروتکل متنی؛
 * بعضی دستورهای DDL با prepared statement اجرا نمی‌شوند.
 */
export async function exec(sql) {
  const [result] = await getPool().query(sql);
  return result;
}

/** اتصال بدون انتخاب دیتابیس، برای ساخت اولیه. */
export async function createDatabaseIfMissing() {
  const connection = await mysql.createConnection(baseConfig);
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await connection.end();
  }
}

export async function healthCheck() {
  const rows = await query('SELECT 1 AS ok');
  return rows.length > 0;
}


/** اجرای چند تغییر به‌صورت اتمی؛ در خطا همه تغییرات برمی‌گردند. */
export async function withTransaction(operation) {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const tx = {
      query: async (sql, params = []) => {
        const [rows] = await connection.execute(sql, params);
        return rows;
      },
      run: async (sql, params = []) => {
        const [result] = await connection.execute(sql, params);
        return result;
      },
    };
    const result = await operation(tx);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}
