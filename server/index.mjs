import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { healthCheck } from './db.mjs';
import { hashPassword, signToken, verifyPassword, verifyToken } from './auth.mjs';
import * as repo from './repository.mjs';
import { ROLE_IDS } from './permissions.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4000);

const app = express();
app.use(cors());
app.use(express.json({ limit: '4mb' }));

const fail = (res, message, status = 400) => res.status(status).json({ message });

/** هر خطا با پیام فارسی → ۴۰۰؛ خطاهای دیتابیس → ۵۰۰ */
const route = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    if (error && error.code) {
      next(error);
      return;
    }
    fail(res, error?.message || 'خطا در انجام عملیات.');
  }
};

const replyWithData = async (res, extra = {}) => {
  const data = await repo.getBootstrap();
  res.json({ data, ...extra });
};

/* ── احراز هویت ─────────────────────────────────────────────── */

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    fail(res, 'ابتدا وارد سامانه شوید.', 401);
    return;
  }
  try {
    const payload = verifyToken(token);
    req.actor = { id: payload.sub, roleId: payload.role, fullName: payload.name };
    next();
  } catch {
    fail(res, 'نشست شما منقضی شده است؛ دوباره وارد شوید.', 401);
  }
}

function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      const permissions = await repo.permissionsForRole(req.actor.roleId);
      if (!permissions.includes(permission)) {
        fail(res, 'شما مجوز انجام این عملیات را ندارید.', 403);
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

/* ── سلامت سرویس ────────────────────────────────────────────── */

app.get(
  '/api/health',
  route(async (_req, res) => {
    try {
      await healthCheck();
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false, message: 'اتصال به دیتابیس برقرار نیست.' });
    }
  }),
);

/* ── ورود ───────────────────────────────────────────────────── */

app.post(
  '/api/auth/login',
  route(async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      fail(res, 'نام کاربری و گذرواژه را وارد کنید.');
      return;
    }
    const found = await repo.findUserByUsername(username);
    if (!found || !verifyPassword(password, found.row.password_hash)) {
      fail(res, 'نام کاربری یا گذرواژه نادرست است.', 401);
      return;
    }
    if (!found.row.active) {
      fail(res, 'حساب کاربری شما غیرفعال است؛ با مدیر سامانه تماس بگیرید.', 403);
      return;
    }

    await repo.touchLogin(found.row.id);
    await repo.addLog(
      { id: found.row.id, fullName: found.row.full_name },
      'auth.login',
      'ورود به سامانه',
      'session',
      found.row.id,
    );

    const token = signToken({
      id: found.row.id,
      roleId: found.row.role_id,
      fullName: found.row.full_name,
    });
    await replyWithData(res, { token, user: { id: found.row.id } });
  }),
);

/* ── دریافت کل داده‌ها ──────────────────────────────────────── */

app.get(
  '/api/data',
  authenticate,
  route(async (_req, res) => {
    await replyWithData(res);
  }),
);

/* ── خودروها ────────────────────────────────────────────────── */

const validateVehicle = (payload) => {
  const plate = payload.plate || {};
  if (!plate.left || !plate.letter || !plate.right || !plate.region) {
    throw new Error('پلاک خودرو باید کامل وارد شود.');
  }
  if (!payload.driverName || !payload.ownerName) {
    throw new Error('نام راننده و نام مالک خودرو الزامی است.');
  }
  if (!payload.cameraAsset || !payload.gpsAsset) {
    throw new Error('شماره اموال دوربین و ردیاب الزامی است.');
  }
  if (!payload.id) throw new Error('شناسه خودرو ارسال نشده است.');
};

app.post(
  '/api/vehicles',
  authenticate,
  requirePermission('vehicles.manage'),
  route(async (req, res) => {
    validateVehicle(req.body);
    await repo.createVehicle(req.body, req.actor);
    await replyWithData(res);
  }),
);

app.put(
  '/api/vehicles/:id',
  authenticate,
  requirePermission('vehicles.manage'),
  route(async (req, res) => {
    if (!req.body.driverName || !req.body.ownerName || !req.body.cameraAsset || !req.body.gpsAsset) {
      throw new Error('اطلاعات خودرو کامل نیست.');
    }
    await repo.updateVehicleRecord(req.params.id, req.body, req.actor);
    await replyWithData(res);
  }),
);

/* ── بازرسی‌ها ──────────────────────────────────────────────── */

app.post(
  '/api/inspections',
  authenticate,
  requirePermission('inspections.create'),
  route(async (req, res) => {
    if (!req.body.id || !req.body.vehicleId) throw new Error('اطلاعات بازرسی کامل نیست.');
    await repo.createInspection(req.body, req.actor);
    await replyWithData(res);
  }),
);

/* ── کاربران ────────────────────────────────────────────────── */

app.post(
  '/api/users',
  authenticate,
  requirePermission('admin.users'),
  route(async (req, res) => {
    const payload = req.body || {};
    if (!payload.fullName || !payload.username || !payload.password) {
      throw new Error('نام، نام کاربری و گذرواژه الزامی است.');
    }
    if (!ROLE_IDS.includes(payload.roleId)) throw new Error('نقش کاربر نامعتبر است.');
    await repo.createUser(payload, hashPassword(payload.password), req.actor);
    await replyWithData(res);
  }),
);

app.put(
  '/api/users/:id',
  authenticate,
  requirePermission('admin.users'),
  route(async (req, res) => {
    const payload = req.body || {};
    if (!payload.fullName || !payload.username) throw new Error('نام و نام کاربری الزامی است.');
    if (!ROLE_IDS.includes(payload.roleId)) throw new Error('نقش کاربر نامعتبر است.');
    const passwordHash = payload.password ? hashPassword(payload.password) : null;
    await repo.updateUserRecord(req.params.id, payload, passwordHash, req.actor);
    await replyWithData(res);
  }),
);

app.patch(
  '/api/users/:id/active',
  authenticate,
  requirePermission('admin.users'),
  route(async (req, res) => {
    await repo.setUserActive(req.params.id, Boolean(req.body?.active), req.actor);
    await replyWithData(res);
  }),
);

/* ── نقش‌ها ─────────────────────────────────────────────────── */

app.patch(
  '/api/roles/:roleId/permissions',
  authenticate,
  requirePermission('admin.roles'),
  route(async (req, res) => {
    const { permission, enabled } = req.body || {};
    await repo.setRolePermission(req.params.roleId, permission, Boolean(enabled), req.actor);
    await replyWithData(res);
  }),
);

/* ── تنظیمات ────────────────────────────────────────────────── */

app.patch(
  '/api/settings',
  authenticate,
  requirePermission('admin.settings'),
  route(async (req, res) => {
    await repo.saveSettings(req.body || {}, req.actor);
    await replyWithData(res);
  }),
);

/* ── ثبت رخداد (خروجی گزارش) ───────────────────────────────── */

app.post(
  '/api/logs',
  authenticate,
  route(async (req, res) => {
    const { description } = req.body || {};
    if (description) {
      await repo.addLog(req.actor, 'report.export', String(description), 'report', 'export');
    }
    res.json({ ok: true });
  }),
);

/* ── سرو فایل‌های ساخته‌شده (اجرای تولید) ──────────────────── */

const distDir = path.join(ROOT, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((_req, res) => {
  res.status(404).json({ message: 'مسیر مورد نظر یافت نشد.' });
});

app.use((error, _req, res, _next) => {
  console.error('[chapar]', error);
  res.status(500).json({ message: 'خطای غیرمنتظره در سرور رخ داد.' });
});

app.listen(PORT, () => {
  console.log(`✔ سرور چاپار روی پورت ${PORT} آماده است — http://localhost:${PORT}`);
});
