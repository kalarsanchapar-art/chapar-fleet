import crypto from 'node:crypto';
import { query, run, withTransaction } from './db.mjs';
import { addLog, toIso } from './repository.mjs';
import { normalizeIranianDigits } from './guest-registration-validation.mjs';

const STATUSES = new Set(['pending', 'approved', 'rejected']);
const DUPLICATE_MESSAGE = 'برای این کد ملی و تاریخ، یک درخواست در انتظار بررسی وجود دارد.';

function mapSummary(row) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    organization: row.organization,
    visitDate: String(row.visit_date || '').slice(0, 10),
    visitTime: String(row.visit_time || '').slice(0, 5),
    status: row.status,
    submittedAt: toIso(row.created_at),
  };
}

function mapRequest(row) {
  return {
    ...mapSummary(row),
    nationalId: row.national_id,
    mobile: row.mobile,
    visitReason: row.visit_reason,
    hostUnit: row.host_unit,
    notes: row.notes || '',
    reviewedAt: row.reviewed_at ? toIso(row.reviewed_at) : null,
    reviewedByName: row.reviewed_by_name || '',
  };
}

function isDuplicateError(error) {
  return /ER_DUP_ENTRY|duplicate entry/i.test(`${error?.code || ''} ${error?.message || ''}`);
}

export async function createGuestRegistrationRequest(payload) {
  const id = crypto.randomUUID();
  const pendingKey = `${payload.nationalId}:${payload.visitDate}`;
  try {
    await run(
      `INSERT INTO guest_registration_requests
        (id, first_name, last_name, national_id, mobile, organization, visit_reason, host_unit,
         visit_date, visit_time, notes, status, pending_key, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [
        id,
        payload.firstName,
        payload.lastName,
        payload.nationalId,
        payload.mobile,
        payload.organization,
        payload.visitReason,
        payload.hostUnit,
        payload.visitDate,
        payload.visitTime,
        payload.notes,
        pendingKey,
      ],
    );
  } catch (error) {
    if (isDuplicateError(error)) throw new Error(DUPLICATE_MESSAGE);
    throw error;
  }
  return id;
}

export async function listGuestRegistrationRequests(filters = {}) {
  const conditions = [];
  const params = [];
  const search = normalizeIranianDigits(String(filters.search || '').replace(/\s+/g, ' ').trim().slice(0, 120));
  if (search) {
    conditions.push('(first_name LIKE ? OR last_name LIKE ? OR CONCAT(first_name, \' \', last_name) LIKE ? OR national_id LIKE ? OR mobile LIKE ?)');
    const term = `%${search}%`;
    const digits = search.replace(/\D/g, '');
    const numericTerm = `%${digits || search}%`;
    params.push(term, term, term, numericTerm, numericTerm);
  }

  if (STATUSES.has(filters.status)) {
    conditions.push('status = ?');
    params.push(filters.status);
  }
  if (filters.dateFrom) {
    conditions.push('visit_date >= ?');
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conditions.push('visit_date <= ?');
    params.push(filters.dateTo);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const page = Math.max(1, Math.min(100000, Number(filters.page) || 1));
  const pageSize = Math.max(1, Math.min(100, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;
  const [countRows, rows] = await Promise.all([
    query(`SELECT COUNT(*) AS total FROM guest_registration_requests ${where}`, params),
    query(
      `SELECT id, first_name, last_name, organization, visit_date, visit_time, status, created_at
       FROM guest_registration_requests ${where}
       ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    ),
  ]);

  return {
    requests: rows.map(mapSummary),
    total: Number(countRows[0]?.total || 0),
    page,
    pageSize,
  };
}

export async function getGuestRegistrationRequest(id) {
  const rows = await query(
    'SELECT * FROM guest_registration_requests WHERE id = ? LIMIT 1',
    [String(id || '').slice(0, 64)],
  );
  return rows[0] ? mapRequest(rows[0]) : null;
}

export async function updateGuestRegistrationRequestStatus(id, status, actor) {
  if (!STATUSES.has(status)) throw new Error('وضعیت درخواست معتبر نیست.');
  const requestId = String(id || '').slice(0, 64);
  let changed = false;

  try {
    await withTransaction(async (tx) => {
      const rows = await tx.query(
        'SELECT id, national_id, visit_date, status FROM guest_registration_requests WHERE id = ? LIMIT 1 FOR UPDATE',
        [requestId],
      );
      const row = rows[0];
      if (!row) throw new Error('درخواست مهمان پیدا نشد.');
      if (row.status === status) return;

      const pendingKey = status === 'pending'
        ? `${row.national_id}:${String(row.visit_date || '').slice(0, 10)}`
        : null;
      const reviewedById = status === 'pending' ? null : actor.id;
      const reviewedByName = status === 'pending' ? null : actor.fullName;
      const reviewedAt = status === 'pending' ? null : new Date().toISOString().slice(0, 19).replace('T', ' ');
      await tx.run(
        `UPDATE guest_registration_requests
            SET status = ?, pending_key = ?, reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?,
                updated_at = UTC_TIMESTAMP()
          WHERE id = ?`,
        [status, pendingKey, reviewedById, reviewedByName, reviewedAt, requestId],
      );
      changed = true;
    });
  } catch (error) {
    if (isDuplicateError(error)) throw new Error(DUPLICATE_MESSAGE);
    throw error;
  }

  if (changed) {
    const labels = { pending: 'در انتظار بررسی', approved: 'تأیید شده', rejected: 'رد شده' };
    await addLog(
      actor,
      'guest.registration.status',
      `تغییر وضعیت درخواست مهمان به «${labels[status]}»`,
      'guest_registration',
      requestId,
    );
  }

  const request = await getGuestRegistrationRequest(requestId);
  if (!request) throw new Error('درخواست مهمان پیدا نشد.');
  return request;
}
