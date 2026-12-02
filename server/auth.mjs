import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET || 'chapar-fleet-dev-secret-change-me';
const TOKEN_TTL = '12h';

/** گذرواژه با scrypt هش می‌شود؛ قالب: salt:hash */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(String(password), salt, 64).toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
  } catch {
    return false;
  }
}

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.roleId, name: user.fullName },
    SECRET,
    { expiresIn: TOKEN_TTL },
  );
}

export function verifyToken(token) {
  return jwt.verify(token, SECRET);
}
