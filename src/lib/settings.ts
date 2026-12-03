import type { AppSettings, Density, ThemeMode } from '../types';

/* ─────────────────────────────────────────────────────────────
   هویت سازمانی، تم و چیدمان سامانه
   ───────────────────────────────────────────────────────────── */

export const DEFAULT_SETTINGS: AppSettings = {
  companyName: 'شرکت کالا رسان چاپار',
  systemName: 'سامانه پایش ناوگان',
  logoDataUrl: '',
  logoLetter: 'چ',
  primaryColor: '#0e2b4d',
  accentColor: '#3d84c6',
  themeMode: 'light',
  density: 'comfortable',
  seoTitle: '',
  seoDescription: 'سامانه پایش ناوگان و مدیریت بازرسی خودروها - شرکت کالا رسان چاپار',
  seoKeywords: 'مدیریت ناوگان، بازرسی خودرو، حمل و نقل چاپار',
  canonicalUrl: 'https://chaparcheck.me/',
  seoImageUrl: '',
};

export const THEME_PRESETS: {
  id: string;
  label: string;
  primaryColor: string;
  accentColor: string;
}[] = [
  { id: 'navy', label: 'سرمه‌ای چاپار', primaryColor: '#0e2b4d', accentColor: '#3d84c6' },
  { id: 'steel', label: 'فولادی', primaryColor: '#1b2a3a', accentColor: '#5b8bb5' },
  { id: 'ocean', label: 'آبی اقیانوسی', primaryColor: '#0b3550', accentColor: '#1e9ab0' },
  { id: 'graphite', label: 'گرافیتی', primaryColor: '#252c36', accentColor: '#8aa4bd' },
];

export const THEME_MODES: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'روشن' },
  { id: 'dark', label: 'تاریک' },
  { id: 'auto', label: 'هماهنگ با سیستم' },
];

export const DENSITIES: { id: Density; label: string; hint: string }[] = [
  { id: 'comfortable', label: 'راحت', hint: 'فاصله بیشتر؛ مناسب لمس در موبایل و تبلت' },
  { id: 'compact', label: 'فشرده', hint: 'ردیف‌های بیشتر روی صفحه؛ مناسب دسکتاپ' },
];

const DARK_BASE = '#101b27';
const LIGHT_BASE = '#ffffff';

export function resolveSettings(partial?: Partial<AppSettings> | null): AppSettings {
  const merged: AppSettings = { ...DEFAULT_SETTINGS, ...(partial ?? {}) };
  return {
    ...merged,
    themeMode:
      merged.themeMode === 'dark' || merged.themeMode === 'auto' ? merged.themeMode : 'light',
    density: merged.density === 'compact' ? 'compact' : 'comfortable',
  };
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

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

function safeColor(value: string | undefined, fallback: string): string {
  return typeof value === 'string' && HEX_PATTERN.test(value) ? value : fallback;
}

/** «خودکار» را با تنظیمات سیستم‌عامل (روشن/تاریک) تطبیق می‌دهد. */
export function resolveThemeMode(mode: ThemeMode | undefined): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light' || !mode) return 'light';
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** با تغییر تم سیستم (در حالت «خودکار») رنگ‌ها را دوباره اعمال می‌کند. */
export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = () => onChange();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

function applyPalette(settings: AppSettings, mode: 'light' | 'dark'): void {
  const root = document.documentElement;
  const primary = safeColor(settings.primaryColor, DEFAULT_SETTINGS.primaryColor);
  const accent = safeColor(settings.accentColor, DEFAULT_SETTINGS.accentColor);
  const dark = mode === 'dark';
  const base = dark ? DARK_BASE : LIGHT_BASE;

  const set = (name: string, value: string) => root.style.setProperty(name, value);

  /* رنگ‌های برندِ همیشه‌تیره: منوی کنار، پوسته ورود و سرصفحه بازرسی */
  set('--brand-950', mix(primary, '#000000', 0.74));
  set('--brand-900', mix(primary, '#000000', 0.52));
  set('--brand-800', mix(primary, '#000000', 0.18));
  set('--brand-700', mix(primary, '#000000', 0.04));
  set('--brand-600', mix(primary, '#ffffff', 0.18));

  set('--blue-400', accent);

  if (dark) {
    /* در تم تاریک، خانواده سرمه‌ای برای متن روشن استفاده می‌شود */
    set('--navy-950', '#f0f6fd');
    set('--navy-900', '#e6eff9');
    set('--navy-800', '#d8e6f4');
    set('--navy-700', '#c3d6e9');
    set('--navy-600', '#adc4da');
    set('--navy-500', '#96aec5');

    set('--blue-200', mix(accent, base, 0.56));
    set('--blue-100', mix(accent, base, 0.75));
    set('--blue-50', mix(accent, base, 0.88));

    set('--info', mix(accent, '#ffffff', 0.5));
    set('--info-bg', mix(accent, base, 0.86));
    set('--info-line', mix(accent, base, 0.68));
  } else {
    set('--navy-950', mix(primary, '#000000', 0.72));
    set('--navy-900', mix(primary, '#000000', 0.5));
    set('--navy-800', primary);
    set('--navy-700', mix(primary, '#000000', 0.14));
    set('--navy-600', mix(primary, '#ffffff', 0.16));
    set('--navy-500', mix(primary, '#ffffff', 0.28));

    set('--blue-200', mix(accent, '#ffffff', 0.55));
    set('--blue-100', mix(accent, '#ffffff', 0.78));
    set('--blue-50', mix(accent, '#ffffff', 0.92));

    set('--info', primary);
    set('--info-bg', mix(accent, '#ffffff', 0.9));
    set('--info-line', mix(accent, '#ffffff', 0.7));
  }
}

/** تم، تراکم و رنگ سازمانی را روی سند اعمال می‌کند. */
export function applyTheme(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const mode = resolveThemeMode(settings.themeMode);
  const primary = safeColor(settings.primaryColor, DEFAULT_SETTINGS.primaryColor);

  applyPalette(settings, mode);

  root.dataset.theme = mode;
  root.dataset.density = settings.density === 'compact' ? 'compact' : 'comfortable';
  root.style.colorScheme = mode;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'dark' ? mix(primary, '#000000', 0.55) : primary);
}

function safeWebUrl(value: string): string {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
  } catch {
    return '';
  }
}

function updateMeta(key: string, content: string, attribute: 'name' | 'property' = 'name'): void {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!content) {
    meta?.remove();
    return;
  }
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attribute, key);
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', content);
}

/** عنوان، توضیحات، اشتراک‌گذاری و آیکن مرورگر را از تنظیمات سازمان اعمال می‌کند. */
export function applySeo(settings: AppSettings): void {
  if (typeof document === 'undefined') return;

  const title = settings.seoTitle.trim() || `${settings.companyName} | ${settings.systemName}`;
  const description = settings.seoDescription.trim() || `${settings.systemName} - ${settings.companyName}`;
  const canonical = safeWebUrl(settings.canonicalUrl);
  const image = safeWebUrl(settings.seoImageUrl);
  document.title = title;

  updateMeta('description', description);
  updateMeta('keywords', settings.seoKeywords.trim());
  updateMeta('og:type', 'website', 'property');
  updateMeta('og:title', title, 'property');
  updateMeta('og:description', description, 'property');
  updateMeta('og:url', canonical || window.location.href, 'property');
  updateMeta('og:image', image, 'property');
  updateMeta('twitter:card', image ? 'summary_large_image' : 'summary');
  updateMeta('twitter:title', title);
  updateMeta('twitter:description', description);
  updateMeta('twitter:image', image);

  let canonicalLink = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) {
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonical;
  } else {
    canonicalLink?.remove();
  }

  let icon = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (settings.logoDataUrl) {
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      document.head.appendChild(icon);
    }
    icon.href = settings.logoDataUrl;
  } else {
    icon?.remove();
  }
}

export function brandTitle(settings: AppSettings): string {
  return `${settings.systemName} ${settings.companyName}`;
}
