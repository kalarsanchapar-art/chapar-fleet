import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { healthCheck } from './db.mjs';
import {
  hashPassword,
  signOAuthState,
  signToken,
  verifyOAuthState,
  verifyPassword,
  verifyToken,
} from './auth.mjs';
import * as repo from './repository.mjs';
import * as mail from './mail.mjs';
import { databaseHint, ensureSchema } from './migrate.mjs';
import { ROLE_IDS } from './permissions.mjs';
import * as securityRepo from './security-repository.mjs';
import * as guestRepo from './guest-repository.mjs';
import * as adminManagement from './admin-management.mjs';
import { createVehicleImportPreview, confirmVehicleImport } from './vehicle-import.mjs';
import { UPLOAD_DIR, backupArchive, backupExists, createBackup, listBackups } from './backups.mjs';
import { barcodePdf, barcodeSvg } from './vehicle-barcode.mjs';
import {
  assertSecureConfig,
  createLoginGuard,
  createRateLimiter,
  isAllowedOrigin,
  isProduction,
  passwordIssues,
  sanitizeText,
  securityHeaders,
} from './security.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4000);
const PRIMARY_ADMIN_ID = String(process.env.PRIMARY_ADMIN_ID || 'usr-admin').trim();

assertSecureConfig();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(securityHeaders);

/**
 * CORS: درخواست‌های هم‌دامنه (خود سامانه) و دامنه‌های ALLOWED_ORIGINS مجازند؛
 * این کار در اجرای محلی، پیش‌نمایش و دامنه واقعی یکسان عمل می‌کند.
 */
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '');
  const self = `${req.protocol}://${req.get('host')}`;

  if (origin && origin !== self && !isAllowedOrigin(origin)) {
    res.status(403).json({ message: 'این دامنه اجازه دسترسی به API را ندارد.' });
    return;
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

app.use('/api/admin/vehicle-import/preview', express.json({ limit: '24mb' }));
/* لوگو به‌صورت data URL داخل تنظیمات می‌آید؛ تا ۳ مگابایت فایل یعنی حدود ۴ مگابایت base64. */
app.use('/api/settings', express.json({ limit: '8mb' }));
app.use(express.json({ limit: '1mb' }));

const fail = (res, message, status = 400) => res.status(status).json({ message });

/** خطاهای دیتابیس و سرویس‌های بیرونی به میان‌افزار خطا می‌روند. */
const route = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (error) {
    if (error && (error.code || error.status)) {
      next(error);
      return;
    }
    fail(res, error?.message || 'خطا در انجام عملیات.');
  }
};

const replyWithData = async (res, extra = {}, actor = null) => {
  const permissions = actor ? await repo.permissionsForRole(actor.roleId) : [];
  const restricted = actor && !permissions.includes('vehicles.view');
  const data = restricted ? await repo.getGuardBootstrap(actor.id) : await repo.getBootstrap();
  res.json({ data, isPrimaryAdmin: Boolean(actor && actor.id === PRIMARY_ADMIN_ID && actor.roleId === 'admin'), ...extra });
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ── محدودیت نرخ ────────────────────────────────────────────── */

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'تعداد درخواست‌ها زیاد است؛ چند لحظه بعد دوباره تلاش کنید.',
});

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'تعداد تلاش‌های ورود زیاد است؛ چند دقیقه بعد دوباره تلاش کنید.',
});

const sensitiveActionLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  message: 'تعداد تلاش‌های عملیات حساس زیاد است؛ چند دقیقه بعد دوباره تلاش کنید.',
});

const loginGuard = createLoginGuard();
const DUMMY_HASH = hashPassword('chapar-dummy-password-1');

app.use('/api', apiLimiter);

/* ── احراز هویت ─────────────────────────────────────────────── */

const authenticate = route(async (req, res, next) => {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    fail(res, 'ابتدا وارد سامانه شوید.', 401);
    return;
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    fail(res, 'نشست شما منقضی شده است؛ دوباره وارد شوید.', 401);
    return;
  }

  /* نقش و فعال بودن حساب از دیتابیس خوانده می‌شود تا تغییر نقش فوراً اعمال شود. */
  const user = await repo.findUserById(String(payload.sub || ''));
  if (!user) {
    fail(res, 'حساب کاربری شما یافت نشد؛ دوباره وارد شوید.', 401);
    return;
  }
  if (!user.active) {
    fail(res, 'حساب کاربری شما غیرفعال است؛ با مدیر سامانه تماس بگیرید.', 403);
    return;
  }

  req.actor = { id: user.id, roleId: user.roleId, fullName: user.fullName };
  next();
});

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

function requireAnyPermission(...required) {
  return async (req, res, next) => {
    try {
      const permissions = await repo.permissionsForRole(req.actor.roleId);
      if (!required.some((permission) => permissions.includes(permission))) {
        fail(res, 'شما مجوز انجام این عملیات را ندارید.', 403);
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

function requirePrimaryAdmin(req, res, next) {
  if (req.actor.id !== PRIMARY_ADMIN_ID || req.actor.roleId !== 'admin') {
    fail(res, 'این بخش محرمانه فقط برای مدیر اصلی سامانه در دسترس است.', 403);
    return;
  }
  next();
}

function requireSensitiveAction(reasonField = 'reason') {
  return async (req, res, next) => {
    try {
      const reason = sanitizeText(req.body?.[reasonField], 2000);
      const password = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.slice(0, 128) : '';
      if (reason.length < 3) {
        fail(res, 'برای عملیات حساس دلیل روشن و معتبر وارد کنید.');
        return;
      }
      if (!password || !(await repo.verifyCurrentPassword(req.actor.id, password))) {
        fail(res, 'گذرواژه فعلی درست نیست؛ عملیات انجام نشد.', 403);
        return;
      }
      req.auditReason = reason;
      next();
    } catch (error) {
      next(error);
    }
  };
}

async function requirePrimaryAdminCreateReauth(req, res, next) {
  if (req.actor.id !== PRIMARY_ADMIN_ID) {
    next();
    return;
  }
  sensitiveActionLimiter(req, res, async () => {
    if (req.actor.roleId !== 'admin') {
      fail(res, 'حساب مدیر اصلی باید نقش مدیر سامانه داشته باشد.', 403);
      return;
    }
    try {
      const reason = sanitizeText(req.body?.auditReason, 2000);
      const password = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.slice(0, 128) : '';
      if (reason.length < 3) {
        fail(res, 'برای ثبت مدیریتی بازرسی، دلیل روشن و معتبر وارد کنید.');
        return;
      }
      if (!password || !(await repo.verifyCurrentPassword(req.actor.id, password))) {
        fail(res, 'گذرواژه فعلی درست نیست؛ عملیات انجام نشد.', 403);
        return;
      }
      req.auditReason = reason;
      next();
    } catch (error) {
      next(error);
    }
  });
}

/* ── سلامت سرویس ────────────────────────────────────────────── */

/** پاسخ سریع بدون دیتابیس؛ برای بررسی سلامت کانتینر (ArvanCloud / Docker). */
app.get('/api/ping', (_req, res) => {
  res.json({ ok: true, at: new Date().toISOString() });
});

/** وضعیت ساختار دیتابیس که هنگام روشن‌شدن سرور بررسی می‌شود. */
const schemaState = { ready: false, message: '' };

app.get(
  '/api/health',
  route(async (_req, res) => {
    const configured = Boolean(String(process.env.DB_HOST || '').trim());
    try {
      await healthCheck();
      res.json({
        ok: schemaState.ready,
        database: true,
        schema: schemaState.ready,
        configured,
        message: schemaState.ready ? '' : schemaState.message || 'ساختار دیتابیس آماده نشده است.',
      });
    } catch (error) {
      res.status(503).json({
        ok: false,
        database: false,
        schema: schemaState.ready,
        configured,
        message: databaseHint(error),
      });
    }
  }),
);

/* ── ورود (با ایمیل یا نام کاربری) ─────────────────────────── */

app.post(
  '/api/auth/login',
  loginLimiter,
  route(async (req, res) => {
    const identifier = sanitizeText(req.body?.identifier ?? req.body?.username, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';

    if (!identifier || !password) {
      fail(res, 'ایمیل یا نام کاربری و گذرواژه را وارد کنید.');
      return;
    }
    if (identifier.includes('@') && !EMAIL_PATTERN.test(identifier)) {
      fail(res, 'قالب ایمیل درست نیست.');
      return;
    }

    const guardKey = [`id:${identifier}`];
    const lock = loginGuard.check(guardKey);
    if (lock.locked) {
      res.setHeader('Retry-After', String(lock.retryAfter));
      fail(
        res,
        'به دلیل تلاش‌های ناموفق، ورود موقتاً قفل شده است؛ چند دقیقه بعد دوباره تلاش کنید.',
        429,
      );
      return;
    }

    const found = await repo.findUserByIdentifier(identifier);
    /* برای شناسه ناموجود هم هش بررسی می‌شود تا زمان پاسخ تفاوت نکند. */
    const valid = found
      ? verifyPassword(password, found.row.password_hash)
      : verifyPassword(password, DUMMY_HASH);

    if (!found || !valid) {
      loginGuard.fail(guardKey);
      await repo.addLog(
        { id: 'system', fullName: 'سامانه' },
        'auth.failed',
        'تلاش ناموفق برای ورود با شناسه نادرست',
        'session',
        'auth',
      );
      fail(res, 'ایمیل/نام کاربری یا گذرواژه نادرست است.', 401);
      return;
    }

    loginGuard.succeed(guardKey);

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
    await replyWithData(res, { token, user: { id: found.row.id } }, {
      id: found.row.id,
      roleId: found.row.role_id,
    });
  }),
);

/* ── دریافت کل داده‌ها ──────────────────────────────────────── */

app.get(
  '/api/data',
  authenticate,
  route(async (req, res) => {
    await replyWithData(res, {}, req.actor);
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
  if (!payload.cameraAsset) {
    throw new Error('شماره اموال دوربین الزامی است.');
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
    if (!req.body.driverName || !req.body.ownerName || !req.body.cameraAsset) {
      throw new Error('اطلاعات خودرو کامل نیست.');
    }
    await repo.updateVehicleRecord(req.params.id, req.body, req.actor);
    await replyWithData(res);
  }),
);

/** بایگانی خودرو — سوابق بازرسی حذف نمی‌شوند. */
app.delete(
  '/api/vehicles/:id',
  authenticate,
  requirePermission('vehicles.manage'),
  route(async (req, res) => {
    await repo.archiveVehicle(req.params.id, req.actor);
    await replyWithData(res);
  }),
);

app.post(
  '/api/vehicles/:id/restore',
  authenticate,
  requirePermission('vehicles.manage'),
  route(async (req, res) => {
    await repo.restoreVehicle(req.params.id, req.actor);
    await replyWithData(res);
  }),
);

/* تصاویر خودرو فقط روی mount تأییدشده ذخیره می‌شوند؛ خود تصویر داخل MySQL قرار نمی‌گیرد. */
const IMAGE_TYPES = {
  'image/jpeg': { extension: '.jpg', signature: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  'image/png': { extension: '.png', signature: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  'image/webp': { extension: '.webp', signature: (buffer) => buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP' },
};

app.post(
  '/api/vehicles/:id/photos',
  authenticate,
  requirePermission('vehicles.manage'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '8mb' }),
  route(async (req, res) => {
    const mimeType = String(req.headers['content-type'] || '').split(';')[0].toLowerCase();
    const image = IMAGE_TYPES[mimeType];
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!image || buffer.length < 12 || !image.signature(buffer)) {
      fail(res, 'فایل باید تصویر معتبر JPEG، PNG یا WebP باشد.');
      return;
    }
    await fs.promises.mkdir(UPLOAD_DIR, { recursive: true, mode: 0o750 });
    const fileName = `vehicle-${crypto.randomUUID()}${image.extension}`;
    const filePath = path.join(UPLOAD_DIR, fileName);
    await fs.promises.writeFile(filePath, buffer, { flag: 'wx', mode: 0o640 });
    try {
      await securityRepo.createVehiclePhoto({
        id: crypto.randomUUID(),
        vehicleId: req.params.id,
        fileName,
        mimeType,
        sizeBytes: buffer.length,
      }, req.actor);
    } catch (error) {
      await fs.promises.unlink(filePath).catch(() => undefined);
      throw error;
    }
    await replyWithData(res);
  }),
);

app.get(
  '/api/vehicles/:id/photo',
  authenticate,
  requireAnyPermission('vehicles.view', 'security.view'),
  route(async (req, res) => {
    const photo = await securityRepo.latestVehiclePhoto(req.params.id);
    if (!photo) {
      fail(res, 'تصویری برای این خودرو ثبت نشده است.', 404);
      return;
    }
    const filePath = path.join(UPLOAD_DIR, path.basename(photo.fileName));
    try {
      await fs.promises.access(filePath, fs.constants.R_OK);
    } catch {
      fail(res, 'فایل تصویر روی دیسک در دسترس نیست.', 404);
      return;
    }
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) fail(res, 'خواندن تصویر خودرو انجام نشد.', 500);
      else res.destroy();
    });
    stream.pipe(res);
  }),
);

/* ── درون‌ریزی اکسل خودرو و سوابق بازرسی ─────────────────────── */

app.post(
  '/api/admin/vehicle-import/preview',
  authenticate,
  requirePrimaryAdmin,
  sensitiveActionLimiter,
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const preview = await createVehicleImportPreview(req.body?.rows, req.actor, req.body?.fileName, {
      existingVehiclesOnly: Boolean(req.body?.existingVehiclesOnly),
    });
    res.json({ preview });
  }),
);

app.post(
  '/api/admin/vehicle-import/confirm',
  authenticate,
  requirePrimaryAdmin,
  sensitiveActionLimiter,
  requireSensitiveAction('auditReason'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const result = await confirmVehicleImport(req.body?.importId, req.actor, req.auditReason);
    res.json({ result });
  }),
);

/* ── بازرسی‌ها ──────────────────────────────────────────────── */

app.post(
  '/api/inspections',
  authenticate,
  requirePermission('inspections.create'),
  requirePrimaryAdminCreateReauth,
  route(async (req, res) => {
    if (!req.body.id || !req.body.vehicleId) throw new Error('اطلاعات بازرسی کامل نیست.');
    const isPrimary = req.actor.id === PRIMARY_ADMIN_ID;
    const inspection = await repo.createInspection(req.body, req.actor, {
      suppressActivityLog: isPrimary,
      auditReason: isPrimary ? req.auditReason : '',
    });
    await replyWithData(res, { inspection }, req.actor);
  }),
);

app.get(
  '/api/admin/inspections',
  authenticate,
  requirePrimaryAdmin,
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await adminManagement.listManagedInspections(req.query));
  }),
);

app.get(
  '/api/admin/inspection-audit',
  authenticate,
  requirePrimaryAdmin,
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await adminManagement.listInspectionAudit(req.query));
  }),
);

app.put(
  '/api/admin/inspections/:id',
  authenticate,
  requirePrimaryAdmin,
  sensitiveActionLimiter,
  requireSensitiveAction(),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const inspection = await adminManagement.updateManagedInspection(
      req.params.id, req.body?.inspection, req.actor, req.auditReason,
    );
    res.json({ inspection });
  }),
);

app.post(
  '/api/admin/inspections/:id/delete',
  authenticate,
  requirePrimaryAdmin,
  sensitiveActionLimiter,
  requireSensitiveAction(),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const inspection = await adminManagement.softDeleteInspection(req.params.id, req.actor, req.auditReason);
    res.json({ inspection });
  }),
);

app.post(
  '/api/admin/inspections/:id/restore',
  authenticate,
  requirePrimaryAdmin,
  sensitiveActionLimiter,
  requireSensitiveAction(),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const inspection = await adminManagement.restoreInspection(req.params.id, req.actor, req.auditReason);
    res.json({ inspection });
  }),
);

/* ── کاربران ────────────────────────────────────────────────── */

function validateUserPayload(payload, { requirePassword }) {
  const fullName = sanitizeText(payload.fullName, 160);
  const username = sanitizeText(payload.username, 64).toLowerCase();
  const email = sanitizeText(payload.email, 160).toLowerCase();
  const phone = sanitizeText(payload.phone, 40);
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (!fullName || !username) throw new Error('نام و نام کاربری الزامی است.');
  if (email && !EMAIL_PATTERN.test(email)) throw new Error('قالب ایمیل کارمند درست نیست.');
  if (!ROLE_IDS.includes(payload.roleId)) throw new Error('نقش کاربر نامعتبر است.');
  if (requirePassword && !password) throw new Error('گذرواژه الزامی است.');
  if (password) {
    const issues = passwordIssues(password);
    if (issues.length > 0) throw new Error(`گذرواژه ضعیف است؛ باید ${issues.join('، ')} داشته باشد.`);
  }

  return { fullName, username, email, phone, password, roleId: payload.roleId, active: payload.active !== false };
}

app.post(
  '/api/users',
  authenticate,
  requirePermission('admin.users'),
  route(async (req, res) => {
    const payload = validateUserPayload(req.body || {}, { requirePassword: true });
    if (!req.body.id) throw new Error('شناسه کاربر ارسال نشده است.');
    await repo.createUser({ ...payload, id: req.body.id }, hashPassword(payload.password), req.actor);
    await replyWithData(res);
  }),
);

app.put(
  '/api/users/:id',
  authenticate,
  requirePermission('admin.users'),
  route(async (req, res) => {
    const payload = validateUserPayload(req.body || {}, { requirePassword: false });
    if (req.params.id === PRIMARY_ADMIN_ID && (payload.roleId !== 'admin' || !payload.active)) {
      fail(res, 'نقش و وضعیت حساب مدیر اصلی را نمی‌توان تغییر داد.', 403);
      return;
    }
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
    if (req.params.id === PRIMARY_ADMIN_ID && !req.body?.active) {
      fail(res, 'حساب مدیر اصلی را نمی‌توان غیرفعال کرد.', 403);
      return;
    }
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
    const description = sanitizeText(req.body?.description, 240);
    if (description) {
      await repo.addLog(req.actor, 'report.export', description, 'report', 'export');
    }
    res.json({ ok: true });
  }),
);

/* ── ماژول مستقل حراست ─────────────────────────────────────── */

app.get(
  '/api/security/bootstrap',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    res.json({ data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.get(
  '/api/security/alerts',
  authenticate,
  requirePermission('security.view'),
  route(async (_req, res) => {
    res.json({ violations: await securityRepo.getOpenSecurityViolations(5) });
  }),
);

app.get(
  '/api/security/vehicle-search',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    res.json({ vehicles: await securityRepo.searchSecurityVehicles(sanitizeText(req.query?.q, 100)) });
  }),
);

app.get(
  '/api/security/events',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    const dateFilter = (value) => {
      const date = sanitizeText(value, 10);
      if (!date) return '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('قالب تاریخ فیلتر معتبر نیست.');
      const parsed = new Date(`${date}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        throw new Error('قالب تاریخ فیلتر معتبر نیست.');
      }
      return date;
    };
    res.json(await securityRepo.listSecurityEvents({
      plate: sanitizeText(req.query?.plate, 32),
      route: sanitizeText(req.query?.route, 200),
      direction: sanitizeText(req.query?.direction, 8),
      lineId: sanitizeText(req.query?.lineId, 64),
      shiftId: sanitizeText(req.query?.shiftId, 64),
      xrayStatus: sanitizeText(req.query?.xrayStatus, 16),
      from: dateFilter(req.query?.from),
      to: dateFilter(req.query?.to),
      page: Number.parseInt(String(req.query?.page || '1'), 10),
      pageSize: Number.parseInt(String(req.query?.pageSize || '30'), 10),
    }));
  }),
);

function securityAttachmentUpload(entityType) {
  return route(async (req, res) => {
    const mimeType = String(req.headers['content-type'] || '').split(';')[0].toLowerCase();
    const image = IMAGE_TYPES[mimeType];
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!image || buffer.length < 12 || !image.signature(buffer)) {
      fail(res, 'فایل باید تصویر معتبر JPEG، PNG یا WebP باشد.');
      return;
    }
    await fs.promises.mkdir(UPLOAD_DIR, { recursive: true, mode: 0o750 });
    const fileName = `security-${entityType}-${crypto.randomUUID()}${image.extension}`;
    const filePath = path.join(UPLOAD_DIR, fileName);
    await fs.promises.writeFile(filePath, buffer, { flag: 'wx', mode: 0o640 });
    try {
      const attachment = await securityRepo.createSecurityAttachment({
        id: crypto.randomUUID(),
        entityType,
        entityId: req.params.id,
        fileName,
        mimeType,
        sizeBytes: buffer.length,
      }, req.actor);
      res.status(201).json({ attachment });
    } catch (error) {
      await fs.promises.unlink(filePath).catch(() => undefined);
      throw error;
    }
  });
}

app.post(
  '/api/security/events/:id/attachments',
  authenticate,
  requirePermission('security.events.manage'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '8mb' }),
  securityAttachmentUpload('event'),
);

app.post(
  '/api/security/violations/:id/attachments',
  authenticate,
  requirePermission('security.violations.manage'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '8mb' }),
  securityAttachmentUpload('violation'),
);

app.get(
  '/api/security/attachments/:id',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    const attachment = await securityRepo.getSecurityAttachment(req.params.id);
    if (!attachment) {
      fail(res, 'پیوست حراست یافت نشد.', 404);
      return;
    }
    const filePath = path.join(UPLOAD_DIR, path.basename(attachment.fileName));
    try {
      await fs.promises.access(filePath, fs.constants.R_OK);
    } catch {
      fail(res, 'فایل تصویر روی دیسک در دسترس نیست.', 404);
      return;
    }
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) fail(res, 'خواندن تصویر حراست انجام نشد.', 500);
      else res.destroy();
    });
    stream.pipe(res);
  }),
);

app.post(
  '/api/security/events',
  authenticate,
  requirePermission('security.events.manage'),
  route(async (req, res) => {
    const plate = sanitizeText(req.body?.plate, 32);
    const direction = String(req.body?.direction || '');
    const xrayStatus = String(req.body?.xrayStatus || 'pending');
    const occurredAt = req.body?.occurredAt ? new Date(req.body.occurredAt) : new Date();
    if (!plate) throw new Error('پلاک کامیون الزامی است.');
    if (!['entry', 'exit'].includes(direction)) throw new Error('نوع ورود یا خروج معتبر نیست.');
    if (!['pending', 'clear', 'flagged', 'not_required'].includes(xrayStatus)) throw new Error('وضعیت ایکس‌ری معتبر نیست.');
    if (Number.isNaN(occurredAt.getTime()) || occurredAt.getTime() > Date.now() + 5 * 60 * 1000) {
      throw new Error('زمان ثبت تردد معتبر نیست.');
    }
    const eventId = crypto.randomUUID();
    await securityRepo.createGateEvent({
      id: eventId,
      plate,
      direction,
      lineId: sanitizeText(req.body?.lineId, 64),
      shiftId: sanitizeText(req.body?.shiftId, 64),
      driverName: sanitizeText(req.body?.driverName, 160),
      carrier: sanitizeText(req.body?.carrier, 160),
      cargo: sanitizeText(req.body?.cargo, 200),
      source: sanitizeText(req.body?.source, 120),
      destination: sanitizeText(req.body?.destination, 120),
      route: sanitizeText(req.body?.route, 200),
      xrayStatus,
      occurredAt: occurredAt.toISOString(),
      notes: sanitizeText(req.body?.notes, 1000),
    }, req.actor);
    res.json({ eventId, data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.post(
  '/api/security/violations',
  authenticate,
  requirePermission('security.violations.manage'),
  route(async (req, res) => {
    const plate = sanitizeText(req.body?.plate, 32);
    const type = sanitizeText(req.body?.type, 120);
    const details = sanitizeText(req.body?.details, 2000);
    const severity = String(req.body?.severity || 'medium');
    if (!plate || !type || !details) throw new Error('پلاک، نوع تخلف و شرح آن الزامی است.');
    if (!['low', 'medium', 'high', 'critical'].includes(severity)) throw new Error('شدت تخلف معتبر نیست.');
    const violationId = crypto.randomUUID();
    await securityRepo.createSecurityViolation({
      id: violationId, plate, type, details, severity,
    }, req.actor);
    res.json({ violationId, data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.patch(
  '/api/security/violations/:id/status',
  authenticate,
  requirePermission('security.violations.manage'),
  route(async (req, res) => {
    const status = String(req.body?.status || '');
    if (!['open', 'closed'].includes(status)) throw new Error('وضعیت تخلف معتبر نیست.');
    await securityRepo.setSecurityViolationStatus(req.params.id, status, req.actor);
    res.json({ data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.post(
  '/api/security/lines',
  authenticate,
  requirePermission('security.lines.manage'),
  route(async (req, res) => {
    const name = sanitizeText(req.body?.name, 120);
    const division = sanitizeText(req.body?.division, 120);
    if (!name || !division) throw new Error('نام خط و تقسیم‌بندی الزامی است.');
    await securityRepo.createSecurityLine({ id: crypto.randomUUID(), name, division }, req.actor);
    res.json({ data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.patch(
  '/api/security/lines/:id/active',
  authenticate,
  requirePermission('security.lines.manage'),
  route(async (req, res) => {
    await securityRepo.setSecurityLineActive(req.params.id, Boolean(req.body?.active), req.actor);
    res.json({ data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.post(
  '/api/security/shifts',
  authenticate,
  requirePermission('security.lines.manage'),
  route(async (req, res) => {
    const name = sanitizeText(req.body?.name, 120);
    const startTime = String(req.body?.startTime || '');
    const endTime = String(req.body?.endTime || '');
    if (!name || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) {
      throw new Error('نام شیفت و ساعت شروع و پایان معتبر الزامی است.');
    }
    await securityRepo.createSecurityShift({ id: crypto.randomUUID(), name, startTime, endTime }, req.actor);
    res.json({ data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.patch(
  '/api/security/shifts/:id/active',
  authenticate,
  requirePermission('security.lines.manage'),
  route(async (req, res) => {
    await securityRepo.setSecurityShiftActive(req.params.id, Boolean(req.body?.active), req.actor);
    res.json({ data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

app.patch(
  '/api/security/notifications/:id/read',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    await securityRepo.markNotificationRead(req.params.id, req.actor.id);
    res.json({ data: await securityRepo.getSecurityBootstrap(req.actor.id) });
  }),
);

/* ── نسخه ۲٫۰: اسکن بارکد خودرو و ثبت خودکار ورود و خروج ────── */

/** فیلتر تاریخ به شکل YYYY-MM-DD؛ مقدار نامعتبر خطای روشن می‌دهد. */
function visitDateFilter(value) {
  const date = sanitizeText(value, 10);
  if (!date) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('قالب تاریخ فیلتر معتبر نیست.');
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error('قالب تاریخ فیلتر معتبر نیست.');
  }
  return date;
}

/** شناسایی خودرو با بارکد اختصاصی؛ اطلاعات از دیتابیس خوانده می‌شود. */
app.get(
  '/api/security/scan',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await securityRepo.lookupVehicleByBarcode(sanitizeText(req.query?.code, 60)));
  }),
);

/** ثبت ورود یا خروج خودرو؛ جهت تردد و زمان از سرور تعیین می‌شود. */
app.post(
  '/api/security/vehicle-visits',
  authenticate,
  requirePermission('security.events.manage'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const result = await securityRepo.recordVehicleGateVisit({
      code: sanitizeText(req.body?.code, 60),
      source: sanitizeText(req.body?.source, 120),
      destination: sanitizeText(req.body?.destination, 120),
      notes: sanitizeText(req.body?.notes, 1000),
    }, req.actor);
    res.status(201).json(result);
  }),
);

/** ثبت خروج از فهرست خودروهای حاضر؛ رکورد اصلی همچنان قطعی است. */
app.post(
  '/api/security/vehicle-visits/:id/exit',
  authenticate,
  requirePermission('security.events.manage'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const visit = await securityRepo.registerVehicleGateExitByVisit(req.params.id, req.actor);
    res.json({ visit });
  }),
);

/** گزارش تردد خودروها؛ فقط خواندن، بدون امکان ویرایش یا حذف. */
app.get(
  '/api/security/vehicle-visits',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await securityRepo.listVehicleGateVisits({
      plate: sanitizeText(req.query?.plate, 60),
      source: sanitizeText(req.query?.source, 120),
      destination: sanitizeText(req.query?.destination, 120),
      status: sanitizeText(req.query?.status, 16),
      from: visitDateFilter(req.query?.from),
      to: visitDateFilter(req.query?.to),
      page: Number.parseInt(String(req.query?.page || '1'), 10),
      pageSize: Number.parseInt(String(req.query?.pageSize || '20'), 10),
    }));
  }),
);

/** خودروهای حاضر در مجموعه برای گزارش حراست. */
app.get(
  '/api/security/inside',
  authenticate,
  requirePermission('security.view'),
  route(async (_req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await securityRepo.listInsideVehicleVisits());
  }),
);

/** درخواست اصلاح رکورد تردد؛ رکورد اصلی هیچ‌گاه تغییر نمی‌کند. */
app.post(
  '/api/security/vehicle-visits/:id/correction-requests',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    const request = await securityRepo.createVehicleVisitCorrection({
      visitId: req.params.id,
      reason: sanitizeText(req.body?.reason, 2000),
    }, req.actor);
    res.status(201).json({ request });
  }),
);

app.get(
  '/api/security/correction-requests',
  authenticate,
  requirePermission('security.view'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await securityRepo.listVehicleVisitCorrections({
      status: sanitizeText(req.query?.status, 16),
    }));
  }),
);

app.patch(
  '/api/security/correction-requests/:id',
  authenticate,
  requirePermission('security.review'),
  route(async (req, res) => {
    const request = await securityRepo.reviewVehicleVisitCorrection(
      req.params.id,
      sanitizeText(req.body?.status, 16),
      sanitizeText(req.body?.note, 1000),
      req.actor,
    );
    res.json({ request });
  }),
);

/** تصویر SVG بارکد اختصاصی خودرو (نمایش، چاپ و تبدیل به PNG در برنامه). */
app.get(
  '/api/vehicles/:id/barcode.svg',
  authenticate,
  requireAnyPermission('vehicles.view', 'security.view'),
  route(async (req, res) => {
    const info = await repo.vehicleBarcodeInfo(req.params.id);
    if (!info) {
      fail(res, 'خودرو یافت نشد.', 404);
      return;
    }
    if (!info.barcode) {
      fail(res, 'برای این خودرو بارکد ساخته نشده است؛ سرور را یک بار اجرا کنید.', 404);
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(barcodeSvg(info.barcode, { plateText: info.plateText }));
  }),
);

/** برچسب PDF بارکد برای چاپ و نصب روی خودرو (۷۰×۴۰ میلی‌متر). */
app.get(
  '/api/vehicles/:id/barcode.pdf',
  authenticate,
  requireAnyPermission('vehicles.view', 'security.view'),
  route(async (req, res) => {
    const info = await repo.vehicleBarcodeInfo(req.params.id);
    if (!info) {
      fail(res, 'خودرو یافت نشد.', 404);
      return;
    }
    if (!info.barcode) {
      fail(res, 'برای این خودرو بارکد ساخته نشده است؛ سرور را یک بار اجرا کنید.', 404);
      return;
    }
    const pdf = barcodePdf(info.barcode, { title: 'CHAPAR FLEET' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.setHeader('Content-Disposition', `attachment; filename="chapar-barcode-${info.barcode}.pdf"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(pdf);
  }),
);

/* ── گزارش و ثبت ورود و خروج خودروهای مهمان (کاربران مجاز) ── */

function guestDateFilter(value) {
  const date = sanitizeText(value, 10);
  if (!date) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('قالب تاریخ فیلتر معتبر نیست.');
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) throw new Error('قالب تاریخ فیلتر معتبر نیست.');
  return date;
}

/** گزارش ورود و خروج مهمانان؛ فقط برای کاربران دارای مجوز. */
app.get(
  '/api/guest/visits',
  authenticate,
  requirePermission('guest.view'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(
      await guestRepo.listGuestVisits({
        name: sanitizeText(req.query?.name, 160),
        plate: sanitizeText(req.query?.plate, 32),
        status: sanitizeText(req.query?.status, 16),
        sort: sanitizeText(req.query?.sort, 16),
        entryFrom: guestDateFilter(req.query?.entryFrom),
        entryTo: guestDateFilter(req.query?.entryTo),
        exitFrom: guestDateFilter(req.query?.exitFrom),
        exitTo: guestDateFilter(req.query?.exitTo),
        page: Number.parseInt(String(req.query?.page || '1'), 10),
        pageSize: Number.parseInt(String(req.query?.pageSize || '20'), 10),
      }),
    );
  }),
);

/** ثبت ورود مهمان توسط کاربر مجاز؛ زمان ورود از ساعت سرور گرفته می‌شود. */
app.post(
  '/api/guest/visits',
  authenticate,
  requirePermission('guest.entry'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const visit = await guestRepo.createGuestVisit({
        fullName: sanitizeText(req.body?.fullName, 160),
        plate: sanitizeText(req.body?.plate, 32),
      }, req.actor);
      res.status(201).json({ visit });
    } catch (error) {
      if (error?.code) {
        console.error('[chapar-guest] ثبت ورود ناموفق بود:', error.code);
        fail(res, 'ثبت ورود مهمان انجام نشد؛ چند لحظه بعد دوباره تلاش کنید.', 503);
        return;
      }
      throw error;
    }
  }),
);

app.post(
  '/api/guest/visits/:id/exit',
  authenticate,
  requirePermission('guest.exit'),
  route(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    /* زمان خروج از ساعت سرور گرفته می‌شود و از درخواست کاربر خوانده نمی‌شود. */
    const visit = await guestRepo.registerGuestExit(req.params.id, req.actor);
    res.json({ visit });
  }),
);

/* ── پشتیبان کامل دیتابیس و تصاویر روی دیسک پایدار ─────────── */

app.get(
  '/api/admin/backups',
  authenticate,
  requirePermission('admin.backup'),
  requirePrimaryAdmin,
  route(async (_req, res) => {
    res.json({ backups: await listBackups() });
  }),
);

app.post(
  '/api/admin/backups',
  authenticate,
  requirePermission('admin.backup'),
  requirePrimaryAdmin,
  route(async (req, res) => {
    const backup = await createBackup();
    await repo.addLog(req.actor, 'backup.create', `ساخت نسخه پشتیبان دیتابیس و تصاویر (${backup.id})`, 'backup', backup.id);
    res.status(201).json({ backup });
  }),
);

app.get(
  '/api/admin/backups/:id/download',
  authenticate,
  requirePermission('admin.backup'),
  requirePrimaryAdmin,
  route(async (req, res) => {
    if (!(await backupExists(req.params.id))) {
      fail(res, 'نسخه پشتیبان یافت نشد.', 404);
      return;
    }
    const archive = backupArchive(req.params.id);
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${archive.fileName}"`);
    archive.stream.on('error', (error) => {
      console.error('[chapar-backup] خطا در ساخت آرشیو:', error?.message || error);
      if (res.headersSent) res.destroy();
    });
    archive.stream.pipe(res);
  }),
);

/* ── صندوق ایمیل سازمانی (اوت‌لوک) ─────────────────────────────
   این بخش فقط برای کاربر واردشده است؛ هر کاربر صندوق خودش را
   می‌بیند و مجوز جداگانه‌ای لازم نیست.
   ───────────────────────────────────────────────────────────── */

/** آدرس بازگشت: همان دامنه‌ای که کاربر از آن وارد شده (فقط دامنه‌های مجاز). */
function requestOrigin(req) {
  const candidate = sanitizeText(req.query?.origin, 200).replace(/\/+$/, '');
  const self = `${req.protocol}://${req.get('host')}`.replace(/\/+$/, '');
  if (candidate && isAllowedOrigin(candidate)) return candidate;
  if (candidate && candidate === self) return self;
  return '';
}

function callbackRedirectUri(req) {
  return `${req.protocol}://${req.get('host')}/api/mail/callback`;
}

function aadstsCode(text) {
  const match = String(text || '').match(/AADSTS\d+/);
  return match ? match[0] : '';
}

app.get(
  '/api/mail/status',
  authenticate,
  requirePermission('mail.view'),
  route(async (req, res) => {
    res.json(await mail.status(req.actor.id, { suggestedRedirect: callbackRedirectUri(req) }));
  }),
);

app.get(
  '/api/mail/diagnostics',
  authenticate,
  requirePermission('mail.view'),
  route(async (req, res) => {
    res.json(mail.diagnostics({ suggestedRedirect: callbackRedirectUri(req) }));
  }),
);

app.get(
  '/api/mail/auth-url',
  authenticate,
  requirePermission('mail.view'),
  route(async (req, res) => {
    if (!mail.mailConfigured()) {
      const info = mail.diagnostics({ suggestedRedirect: callbackRedirectUri(req) });
      fail(
        res,
        `اتصال اوت‌لوک در سرور تنظیم نشده است؛ این مقادیر در فایل .env خالی است: ${info.missing.join('، ')}`,
      );
      return;
    }
    const origin = requestOrigin(req);
    res.json({ url: mail.authorizationUrl(signOAuthState(req.actor.id, origin)) });
  }),
);

app.get(
  '/api/mail/callback',
  route(async (req, res) => {
    const { code, error, error_description: errorDescription } = req.query || {};
    const state = verifyOAuthState(String(req.query?.state || ''));
    /* مقصد بازگشت: اول دامنهٔ ثبت‌شده در وضعیت امضاشده، بعد همان
       دامنه‌ای که مرورگر در آن است (دامنهٔ Redirect URI در Azure).
       APP_ORIGIN به‌عنوان مقصد استفاده نمی‌شود تا اگر روی سرور اشتباه
       تنظیم شده باشد، کاربر به http روی IP خام فرستاده نشود. */
    const self = `${req.protocol}://${req.get('host')}`.replace(/\/+$/, '');
    const target = `${(state && state.origin) || self}/#/mail`;
    const fallback = `${self}/#/mail`;

    if (error) {
      const hint = aadstsCode(errorDescription) || sanitizeText(error, 40);
      res.redirect(`${target}?mail=denied${hint ? `&code=${encodeURIComponent(hint)}` : ''}`);
      return;
    }

    if (!state || !code) {
      res.redirect(`${fallback}?mail=invalid`);
      return;
    }

    const actor = await repo.findUserById(state.userId);
    if (!actor || !actor.active) {
      res.redirect(`${target}?mail=invalid`);
      return;
    }

    try {
      await mail.connectUser(state.userId, String(code));
      await repo.addLog(
        actor,
        'mail.connect',
        'اتصال صندوق ایمیل سازمانی به اوت‌لوک',
        'mail',
        state.userId,
      );
      res.redirect(`${target}?mail=connected`);
    } catch (error_) {
      const hint = error_?.reason || '';
      console.error('[chapar-mail] اتصال ناموفق:', hint || error_?.message || error_);
      res.redirect(`${target}?mail=failed${hint ? `&code=${encodeURIComponent(hint)}` : ''}`);
    }
  }),
);

app.post(
  '/api/mail/disconnect',
  authenticate,
  requirePermission('mail.view'),
  route(async (req, res) => {
    await mail.disconnectUser(req.actor.id);
    await repo.addLog(
      req.actor,
      'mail.disconnect',
      'قطع اتصال صندوق ایمیل سازمانی از اوت‌لوک',
      'mail',
      req.actor.id,
    );
    res.json({ ok: true });
  }),
);

app.get(
  '/api/mail/messages',
  authenticate,
  requirePermission('mail.view'),
  route(async (req, res) => {
    res.json(await mail.inbox(req.actor.id, req.query?.top));
  }),
);

app.get(
  '/api/mail/messages/:id',
  authenticate,
  requirePermission('mail.view'),
  route(async (req, res) => {
    res.json(await mail.message(req.actor.id, req.params.id));
  }),
);

app.post(
  '/api/mail/messages/:id/read',
  authenticate,
  requirePermission('mail.view'),
  route(async (req, res) => {
    res.json(await mail.markRead(req.actor.id, req.params.id));
  }),
);

/* ── سرو فایل‌های ساخته‌شده (اجرای تولید) ──────────────────── */

const distDir = path.join(ROOT, 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (String(filePath).endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use('/api', (_req, res) => {
  res.status(404).json({ message: 'مسیر مورد نظر یافت نشد.' });
});

app.use((_req, res) => {
  res.status(404).json({ message: 'مسیر مورد نظر یافت نشد.' });
});

app.use((error, _req, res, _next) => {
  const status = Number(error?.status) || 500;

  if (status === 413) {
    res.status(413).json({ message: 'حجم پیش‌نمایش اکسل از حد مجاز بیشتر است؛ تعداد ردیف‌ها یا حجم متن را کاهش دهید.' });
    return;
  }

  if (error?.code) {
    console.error('[chapar] خطای دیتابیس:', error.code, error.sqlMessage || error.message || '');
    res.status(503).json({ message: databaseHint(error) });
    return;
  }

  if (status >= 500) {
    console.error('[chapar]', error?.message || error);
    res.status(status).json({ message: error?.publicMessage || 'خطای غیرمنتظره در سرور رخ داد.' });
    return;
  }

  res.status(status).json({ message: error?.publicMessage || error?.message || 'درخواست انجام نشد.' });
});

/** پیش از پذیرش درخواست‌ها، ساختار دیتابیس ساخته و به‌روز می‌شود. */
async function start() {
  const dbConfigured = Boolean(String(process.env.DB_HOST || '').trim());

  if (!dbConfigured) {
    schemaState.ready = false;
    schemaState.message = 'دیتابیس تنظیم نشده است (DB_HOST در .env یا متغیرهای محیطی نیست).';
    console.log('ℹ دیتابیس تنظیم نشده است؛ رابط کاربری در حالت محلی (مرورگر) کار می‌کند.');
  } else if (String(process.env.DB_AUTO_SCHEMA || '1') !== '0') {
    try {
      await ensureSchema({ log: (line) => console.log('[chapar-db]', line) });
      schemaState.ready = true;
      schemaState.message = '';
      console.log('✔ ساختار دیتابیس بررسی و آماده شد.');
    } catch (error) {
      schemaState.ready = false;
      schemaState.message = databaseHint(error);
      console.error('✖ آماده‌سازی دیتابیس انجام نشد:', error?.message || error);
      console.error(`  ${schemaState.message}`);
    }
  } else {
    try {
      await healthCheck();
      schemaState.ready = true;
    } catch (error) {
      schemaState.ready = false;
      schemaState.message = databaseHint(error);
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`✔ سرور چاپار روی پورت ${PORT} آماده است — http://localhost:${PORT}`);
    if (!isProduction()) {
      console.log('  حالت توسعه: پیام‌های خطا دقیق‌تر گزارش می‌شوند.');
    }
    if (!mail.mailConfigured()) {
      console.log('  صندوق ایمیل اوت‌لوک تنظیم نشده است (MICROSOFT_CLIENT_ID/SECRET/REDIRECT_URI).');
    }
    if (!schemaState.ready) {
      console.log(`  ⚠ ${schemaState.message}`);
    }
  });
}

void start();
