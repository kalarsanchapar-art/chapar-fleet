import type { AppSettings } from '../types';

/* ─────────────────────────────────────────────────────────────
   هویت سازمانی و پوسته سامانه
   ───────────────────────────────────────────────────────────── */

export const DEFAULT_SETTINGS: AppSettings = {
  companyName: 'شرکت کالا رسان چاپار',
  systemName: 'سامانه پایش ناوگان',
  logoDataUrl: '',
  logoLetter: 'چ',
  primaryColor: '#0e2b4d',
  accentColor: '#3d84c6',
};

export function resolveSettings(partial?: Partial<AppSettings> | null): AppSettings {
  return { ...DEFAULT_SETTINGS, ...(partial ?? {}) };
}

function clamp(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function toRgb(hex: string): { r: number; g: number; b: number } {
  const clean = String(hex || '').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((char) => char + char)
          .join('')
      : clean;
  const numeric = Number.parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(numeric) || full.length < 6) {
    return { r: 14, g: 43, b: 77 };
  }
  return { r: (numeric >> 16) & 255, g: (numeric >> 8) & 255, b: numeric & 255 };
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((value) => clamp(value).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Mixes a colour toward black (amount > 0) or white with target '#ffffff'. */
export function mix(hex: string, target: string, amount: number): string {
  const from = toRgb(hex);
  const to = toRgb(target);
  const ratio = Math.max(0, Math.min(1, amount));
  return toHex(
    from.r + (to.r - from.r) * ratio,
    from.g + (to.g - from.g) * ratio,
    from.b + (to.b - from.b) * ratio,
  );
}

/** Applies the organisation palette to the CSS custom properties. */
export function applyTheme(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const primary = settings.primaryColor || DEFAULT_SETTINGS.primaryColor;
  const accent = settings.accentColor || DEFAULT_SETTINGS.accentColor;

  const set = (name: string, value: string) => root.style.setProperty(name, value);

  set('--navy-950', mix(primary, '#000000', 0.72));
  set('--navy-900', mix(primary, '#000000', 0.5));
  set('--navy-800', primary);
  set('--navy-700', mix(primary, '#000000', 0.14));
  set('--navy-600', mix(primary, '#ffffff', 0.16));
  set('--navy-500', mix(primary, '#ffffff', 0.28));

  set('--blue-400', accent);
  set('--blue-200', mix(accent, '#ffffff', 0.55));
  set('--blue-100', mix(accent, '#ffffff', 0.78));
  set('--blue-50', mix(accent, '#ffffff', 0.92));

  set('--info', primary);
  set('--info-bg', mix(accent, '#ffffff', 0.9));
  set('--info-line', mix(accent, '#ffffff', 0.7));
}

export function brandTitle(settings: AppSettings): string {
  return `${settings.systemName} ${settings.companyName}`;
}
