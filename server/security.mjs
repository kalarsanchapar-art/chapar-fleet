import crypto from 'node:crypto';

/* ─────────────────────────────────────────────────────────────
   امنیت سرور: هدرها، محدودیت نرخ، سیاست گذرواژه و رمزنگاری توکن
   ───────────────────────────────────────────────────────────── */

const DEV_SECRET = 'chapar-fleet-dev-secret-change-me';

export function isProduction() {
  return process.env.NODE_ENV === 'production';
}

export function jwtSecret() {
  return String(process.env.JWT_SECRET || DEV_SECRET);
}

export const isDevSecret = jwtSecret() === DEV_SECRET || jwtSecret().startsWith('change-this');

/**
 * پیش از اجرا: در محیط تولید اگر کلید امضا کوتاه یا پیش‌فرض باشد،
 * هشدار داده می‌شود (کلید موقت تصادفی در auth.mjs ساخته می‌شود).
 */
export function assertSecureConfig() {
  if (!isProduction()) return;
  if (isDevSecret || jwtSecret().length < 32) {
    console.warn(
      '⚠ JWT_SECRET تنظیم نشده یا کوتاه است؛ برای محیط واقعی یک مقدار تصادفی حداقل ۳۲ نویسه بگذارید.',
    );
  }
}

/** همان سیاست سمت کاربر: حداقل ۸ نویسه، شامل حرف و رقم. */
export function passwordIssues(password) {
  const value = String(password ?? '');
  const issues = [];
  if (value.length < 8) issues.push('حداقل ۸ نویسه');
  if (value.length > 128) issues.push('حداکثر ۱۲۸ نویسه');
  if (!/[A-Za-z]/.test(value)) issues.push('شامل حرف انگلیسی');
  if (!/\d/.test(value)) issues.push('شامل رقم');
  return issues;
}

/** ورودی متنی را کوتاه، بدون کاراکتر کنترلی و آماده ذخیره می‌کند. */
export function sanitizeText(value, max = 200) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(1, max));
}

const allowedOrigins = new Set(
  String(
    process.env.ALLOWED_ORIGINS ||
      'http://localhost:5173,http://localhost:4173,http://localhost:4000',
  )
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
);

export const corsOptions = {
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    if (allowedOrigins.has(String(origin).replace(/\/+$/, ''))) {
      callback(null, true);
      return;
    }
    const error = new Error('این دامنه اجازه دسترسی به API را ندارد.');
    error.status = 403;
    error.publicMessage = 'این دامنه اجازه دسترسی به API را ندارد.';
    callback(error);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  maxAge: 600,
};

/** آیا این دامنه در فهرست مجاز است (برای بازگشت امن از صفحه ورود مایکروسافت). */
export function isAllowedOrigin(origin) {
  if (!origin) return false;
  return allowedOrigins.has(String(origin).replace(/\/+$/, ''));
}

const connectSources = [`'self'`, ...Array.from(allowedOrigins)].join(' ');

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data:",
  `connect-src ${connectSources}`,
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

/** هدرهای امنیتی برای همه پاسخ‌ها؛ CSP فقط روی صفحه‌های HTML. */
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  // سامانه داخلی است و نباید در موتورهای جستجو دیده شود.
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (req.secure || String(process.env.TRUST_PROXY || '0') !== '0') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (req.method === 'GET' && !req.path.startsWith('/api/')) {
    res.setHeader('Content-Security-Policy', CSP);
  }

  next();
}

/** محدودیت نرخ ساده و درون‌حافظه‌ای (برای یک نمونه سرور کافی است). */
export function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();

  const sweep = (now) => {
    if (hits.size < 2000) return;
    hits.forEach((entry, key) => {
      if (entry.resetAt <= now) hits.delete(key);
    });
  };

  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = String(req.ip || 'unknown');
    const entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      res.status(429).json({ message });
      return;
    }

    sweep(now);
    next();
  };
}

/**
 * قفل موقت پس از تلاش‌های ناموفق ورود.
 * برای هر شناسه (ایمیل/نام کاربری) جداگانه شمرده می‌شود.
 */
export function createLoginGuard({
  windowMs = 15 * 60 * 1000,
  maxFailures = 5,
  lockMs = 15 * 60 * 1000,
} = {}) {
  const state = new Map();

  const cleanup = () => {
    const now = Date.now();
    state.forEach((entry, key) => {
      if ((entry.lockedUntil || 0) <= now && entry.firstAt + windowMs <= now) state.delete(key);
    });
  };

  return {
    check(keys) {
      const now = Date.now();
      let wait = 0;
      keys.forEach((key) => {
        const entry = state.get(key);
        if (entry && entry.lockedUntil > now) wait = Math.max(wait, entry.lockedUntil - now);
      });
      if (wait > 0) return { locked: true, retryAfter: Math.ceil(wait / 1000) };
      cleanup();
      return { locked: false, retryAfter: 0 };
    },
    fail(keys) {
      const now = Date.now();
      keys.forEach((key) => {
        const entry = state.get(key);
        if (!entry || entry.firstAt + windowMs <= now) {
          state.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
          return;
        }
        entry.count += 1;
        if (entry.count >= maxFailures) entry.lockedUntil = now + lockMs;
      });
    },
    succeed(keys) {
      keys.forEach((key) => state.delete(key));
    },
  };
}

/* ── رمزنگاری توکن‌های ایمیل (AES-256-GCM) ─────────────────── */

let cachedKey = null;

function encryptionKey() {
  if (cachedKey) return cachedKey;
  const secret = String(process.env.MAIL_ENCRYPTION_KEY || jwtSecret());
  cachedKey = crypto.scryptSync(secret, 'chapar-mail-v1', 32);
  return cachedKey;
}

export function encryptValue(plain) {
  const text = String(plain ?? '');
  if (!text) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${data.toString('base64url')}`;
}

export function decryptValue(stored) {
  const value = String(stored ?? '');
  if (!value) return '';
  if (!value.startsWith('v1.')) return ''; // قالب ناشناخته → بدون مقدار
  const parts = value.split('.');
  if (parts.length !== 4) return '';
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      encryptionKey(),
      Buffer.from(parts[1], 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return '';
  }
}
