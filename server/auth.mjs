import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { isDevSecret, isProduction, jwtSecret } from './security.mjs';

/* ─────────────────────────────────────────────────────────────
   احراز هویت: هش گذرواژه با scrypt و توکن JWT با الگوریتم ثابت
   ───────────────────────────────────────────────────────────── */

const ALGORITHM = 'HS256';
const ISSUER = 'chapar-fleet';
const AUDIENCE = 'chapar-fleet-web';
const STATE_AUDIENCE = 'chapar-mail';
const SECRET = jwtSecret();
const TOKEN_TTL = String(process.env.JWT_TTL || '12h');

if (isProduction() && (isDevSecret || SECRET.length < 32)) {
  throw new Error('JWT_SECRET در محیط تولید باید یک مقدار تصادفی و حداقل ۳۲ نویسه باشد.');
}

/** گذرواژه با scrypt هش می‌شود؛ قالب: salt:hash */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !String(stored).includes(':')) return false;
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  let candidate;
  try {
    candidate = crypto.scryptSync(String(password), salt, 64).toString('hex');
  } catch {
    return false;
  }
  try {
    const left = Buffer.from(hash, 'hex');
    const right = Buffer.from(candidate, 'hex');
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.roleId, name: user.fullName },
    SECRET,
    { algorithm: ALGORITHM, expiresIn: TOKEN_TTL, issuer: ISSUER, audience: AUDIENCE },
  );
}

export function verifyToken(token) {
  const value = String(token || '');
  if (value.length < 20 || value.length > 4096) throw new Error('توکن نامعتبر است.');
  return jwt.verify(value, SECRET, {
    algorithms: [ALGORITHM],
    issuer: ISSUER,
    audience: AUDIENCE,
    maxAge: TOKEN_TTL,
  });
}

/** وضعیت امضاشده برای جریان اتصال اوت‌لوک (محافظت در برابر CSRF). */
export function signOAuthState(userId, origin = '') {
  return jwt.sign({ sub: userId, purpose: 'mail-oauth', origin: String(origin || '') }, SECRET, {
    algorithm: ALGORITHM,
    expiresIn: '10m',
    issuer: ISSUER,
    audience: STATE_AUDIENCE,
  });
}

export function verifyOAuthState(state) {
  try {
    const payload = jwt.verify(String(state || ''), SECRET, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: STATE_AUDIENCE,
    });
    if (payload.purpose !== 'mail-oauth' || !payload.sub) return null;
    return { userId: String(payload.sub), origin: String(payload.origin || '') };
  } catch {
    return null;
  }
}
