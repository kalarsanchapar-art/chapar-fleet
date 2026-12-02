import type { Database, Session } from '../types';
import { resolveSettings } from './settings';

/* ─────────────────────────────────────────────────────────────
   Local persistence. The frontend runs standalone with realistic
   sample data; swapping these two functions for HTTP calls is the
   only change needed to point the UI at a real API.
   ───────────────────────────────────────────────────────────── */

const DB_KEY = 'chapar-fleet:db:v1';
const SESSION_KEY = 'chapar-fleet:session:v1';

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable (private mode) — the app still works in memory */
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function loadDatabase(createSeed: () => Database): Database {
  const raw = safeGet(DB_KEY);
  if (!raw) return createSeed();
  try {
    const parsed = JSON.parse(raw) as Database;
    if (!parsed || !Array.isArray(parsed.vehicles) || !Array.isArray(parsed.inspections)) {
      return createSeed();
    }
    // داده‌های ذخیره‌شده پیش از افزودن تنظیمات، با مقادیر پیش‌فرض تکمیل می‌شوند.
    return { ...parsed, settings: resolveSettings(parsed.settings) };
  } catch {
    return createSeed();
  }
}

export function saveDatabase(db: Database): void {
  safeSet(DB_KEY, JSON.stringify(db));
}

export function loadSession(): Session | null {
  const raw = safeGet(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    return parsed && parsed.userId ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  safeSet(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  safeRemove(SESSION_KEY);
}

export function resetDatabase(): void {
  safeRemove(DB_KEY);
  safeRemove(SESSION_KEY);
}
