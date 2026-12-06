import type {
  BackupInfo,
  Database,
  GuestVisit,
  GuestVisitPage,
  MailInbox,
  MailMessageDetail,
  MailStatus,
  Inspection,
  InspectionAuditPage,
  InspectionPage,
  SecurityAttachment,
  SecurityBootstrap,
  SecurityEventPage,
  SecurityVehicle,
  SecurityViolation,
  VehicleGateVisit,
  VehicleScanResult,
  VehicleVisitCorrection,
  VehicleVisitPage,
  VehicleVisitRecordResult,
} from '../types';
import type {
  VehicleImportCandidate,
  VehicleImportPreview,
  VehicleImportResult,
} from './vehicle-xlsx-import';

/* ─────────────────────────────────────────────────────────────
   لایه ارتباط با سرور (API)
   اگر سروری در دسترس نباشد، برنامه در حالت محلی (localStorage)
   کار می‌کند و هیچ خطایی به کاربر نشان داده نمی‌شود.
   ───────────────────────────────────────────────────────────── */

const TOKEN_KEY = 'chapar-fleet:token';
const USER_KEY = 'chapar-fleet:token-user';

const configured = (import.meta.env.VITE_API_URL as string | undefined) || '';
const BASE = configured ? configured.replace(/\/$/, '') : '/api';

export interface DataResponse {
  data: Database;
  isPrimaryAdmin?: boolean;
}

export interface LoginResponse extends DataResponse {
  token: string;
  user: { id: string };
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

let token: string | null = readStored(TOKEN_KEY);
let tokenUserId: string | null = readStored(USER_KEY);

export function getToken(): string | null {
  return token;
}

export function getTokenUserId(): string | null {
  return tokenUserId;
}

export function setToken(nextToken: string, userId: string): void {
  token = nextToken;
  tokenUserId = userId;
  writeStored(TOKEN_KEY, nextToken);
  writeStored(USER_KEY, userId);
}

export function clearToken(): void {
  token = null;
  tokenUserId = null;
  removeStored(TOKEN_KEY);
  removeStored(USER_KEY);
}

export function isServerConfigured(): boolean {
  return true;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { includeToken?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (options.includeToken !== false && token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('ارتباط با سرور برقرار نشد.', 0);
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    // پاسخ HTML یا خالی یعنی پاسخ از سرور API نیست یا پروکسی جلوی سرور درخواست را بسته است.
    const reason =
      response.status === 413
        ? 'حجم درخواست بیشتر از سقف سرور یا پروکسی است (کد ۴۱۳).'
        : response.status === 502 || response.status === 504
          ? `سرور یا پروکسی جلوی آن پاسخ درستی نداد (کد ${response.status}).`
          : `پاسخ سرور قابل خواندن نیست (کد ${response.status || 0}).`;
    throw new ApiError(reason, response.status || 0);
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'message' in payload
        ? String((payload as { message?: string }).message)
        : 'خطا در انجام درخواست.';
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

async function authorizedBlob(path: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      headers: { Accept: '*/*', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    throw new ApiError('ارتباط با سرور برقرار نشد.', 0);
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(payload?.message || 'دریافت فایل انجام نشد.', response.status);
  }
  return response.blob();
}

/** پاسخ متنی (مثل SVG بارکد) با همان خطاهای خوانا. */
async function authorizedText(path: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      headers: { Accept: 'image/svg+xml,text/plain', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    throw new ApiError('ارتباط با سرور برقرار نشد.', 0);
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(payload?.message || 'دریافت بارکد انجام نشد.', response.status);
  }
  return response.text();
}

async function downloadFile(path: string, fileName: string): Promise<void> {
  const blob = await authorizedBlob(path);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** فیلترهای خالی از نشانی حذف می‌شوند تا گزارش‌ها تمیز بمانند. */
function filtersToQuery(filters: Record<string, string | number>): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (String(value)) params.set(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}

export interface ServerProbe {
  /** آیا سرور Node به درخواست پاسخ داد */
  reachable: boolean;
  /** آیا دیتابیس و ساختار آن آماده است */
  ok: boolean;
  /** آیا سرور اصلاً دیتابیس تنظیم‌شده دارد (DB_HOST) */
  configured: boolean;
  /** پیام قابل‌فهم برای کاربر (از پاسخ /api/health) */
  message: string;
}

/** بررسی می‌کند سرور API واقعاً بالاست و دیتابیس آماده است (نه فقط یک صفحه HTML). */
export async function probeServer(timeoutMs = 4000): Promise<ServerProbe> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${BASE}/health`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const payload = (await response.json().catch(() => null)) as
      | { ok?: boolean; message?: string; configured?: boolean }
      | null;

    if (!payload || typeof payload !== 'object') {
      return { reachable: false, ok: false, configured: false, message: '' };
    }

    return {
      reachable: true,
      ok: payload.ok === true,
      configured: payload.configured === true,
      message: String(payload.message || ''),
    };
  } catch {
    return { reachable: false, ok: false, configured: false, message: '' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function detectServer(timeoutMs = 2500): Promise<boolean> {
  return (await probeServer(timeoutMs)).ok;
}

export const api = {
  login(identifier: string, password: string): Promise<LoginResponse> {
    return request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
  },
  data(): Promise<DataResponse> {
    return request<DataResponse>('/data');
  },
  post<T = DataResponse>(path: string, body: unknown): Promise<T> {
    return request<T>(path, { method: 'POST', body: JSON.stringify(body) });
  },
  put<T = DataResponse>(path: string, body: unknown): Promise<T> {
    return request<T>(path, { method: 'PUT', body: JSON.stringify(body) });
  },
  patch(path: string, body: unknown): Promise<DataResponse> {
    return request<DataResponse>(path, { method: 'PATCH', body: JSON.stringify(body) });
  },
  del<T = DataResponse>(path: string): Promise<T> {
    return request<T>(path, { method: 'DELETE' });
  },
  managedInspections(filters: Record<string, string | number>): Promise<InspectionPage> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => params.set(key, String(value)));
    return request<InspectionPage>(`/admin/inspections?${params.toString()}`);
  },
  inspectionAudit(filters: Record<string, string | number>): Promise<InspectionAuditPage> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => params.set(key, String(value)));
    return request<InspectionAuditPage>(`/admin/inspection-audit?${params.toString()}`);
  },
  previewVehicleImport(fileName: string, rows: VehicleImportCandidate[], existingVehiclesOnly = false): Promise<{ preview: VehicleImportPreview }> {
    return request<{ preview: VehicleImportPreview }>('/admin/vehicle-import/preview', {
      method: 'POST',
      body: JSON.stringify({ fileName, rows, existingVehiclesOnly }),
    });
  },
  confirmVehicleImport(
    importId: string,
    currentPassword: string,
    auditReason: string,
  ): Promise<{ result: VehicleImportResult }> {
    return request<{ result: VehicleImportResult }>('/admin/vehicle-import/confirm', {
      method: 'POST',
      body: JSON.stringify({ importId, currentPassword, auditReason }),
    });
  },
  updateManagedInspection(
    id: string,
    inspection: Inspection,
    reason: string,
    currentPassword: string,
  ): Promise<{ inspection: Inspection }> {
    return request<{ inspection: Inspection }>(`/admin/inspections/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ inspection, reason, currentPassword }),
    });
  },
  deleteManagedInspection(id: string, reason: string, currentPassword: string): Promise<{ inspection: Inspection }> {
    return request<{ inspection: Inspection }>(`/admin/inspections/${encodeURIComponent(id)}/delete`, {
      method: 'POST',
      body: JSON.stringify({ reason, currentPassword }),
    });
  },
  restoreManagedInspection(id: string, reason: string, currentPassword: string): Promise<{ inspection: Inspection }> {
    return request<{ inspection: Inspection }>(`/admin/inspections/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
      body: JSON.stringify({ reason, currentPassword }),
    });
  },
  log(description: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>('/logs', {
      method: 'POST',
      body: JSON.stringify({ description }),
    });
  },
  securityBootstrap(): Promise<{ data: SecurityBootstrap }> {
    return request<{ data: SecurityBootstrap }>('/security/bootstrap');
  },
  securityAlerts(): Promise<{ violations: SecurityViolation[] }> {
    return request<{ violations: SecurityViolation[] }>('/security/alerts');
  },
  securityPost(path: string, body: unknown): Promise<{ data: SecurityBootstrap; eventId?: string; violationId?: string }> {
    return request<{ data: SecurityBootstrap; eventId?: string; violationId?: string }>(path, { method: 'POST', body: JSON.stringify(body) });
  },
  securityEvents(filters: Record<string, string | number>): Promise<SecurityEventPage> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (String(value)) params.set(key, String(value));
    });
    return request<SecurityEventPage>(`/security/events?${params.toString()}`);
  },
  uploadSecurityAttachment(entityType: 'events' | 'violations', entityId: string, file: File): Promise<{ attachment: SecurityAttachment }> {
    return fetch(`${BASE}/security/${entityType}/${encodeURIComponent(entityId)}/attachments`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': file.type,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: file,
    }).then(async (response) => {
      const payload = (await response.json().catch(() => null)) as { message?: string; attachment?: SecurityAttachment } | null;
      if (!response.ok) throw new ApiError(payload?.message || 'بارگذاری پیوست انجام نشد.', response.status);
      if (!payload?.attachment) throw new ApiError('پاسخ بارگذاری پیوست قابل خواندن نیست.', response.status);
      return { attachment: payload.attachment };
    });
  },
  securityAttachment(id: string): Promise<Blob> {
    return authorizedBlob(`/security/attachments/${encodeURIComponent(id)}`);
  },

  securityPatch(path: string, body: unknown): Promise<{ data: SecurityBootstrap }> {
    return request<{ data: SecurityBootstrap }>(path, { method: 'PATCH', body: JSON.stringify(body) });
  },
  searchSecurityVehicles(queryText: string): Promise<{ vehicles: SecurityVehicle[] }> {
    return request<{ vehicles: SecurityVehicle[] }>(`/security/vehicle-search?q=${encodeURIComponent(queryText)}`);
  },
  markSecurityNotificationRead(id: string): Promise<{ data: SecurityBootstrap }> {
    return request<{ data: SecurityBootstrap }>(`/security/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },
  uploadVehiclePhoto(id: string, file: File): Promise<DataResponse> {
    return fetch(`${BASE}/vehicles/${encodeURIComponent(id)}/photos`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': file.type,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: file,
    }).then(async (response) => {
      const payload = (await response.json().catch(() => null)) as { message?: string } | DataResponse | null;
      if (!response.ok) {
        throw new ApiError(
          payload && 'message' in payload ? String(payload.message || 'بارگذاری تصویر انجام نشد.') : 'بارگذاری تصویر انجام نشد.',
          response.status,
        );
      }
      return payload as DataResponse;
    });
  },
  vehiclePhoto(id: string): Promise<Blob> {
    return authorizedBlob(`/vehicles/${encodeURIComponent(id)}/photo`);
  },
  securityVehiclePhoto(id: string): Promise<Blob> {
    return authorizedBlob(`/vehicles/${encodeURIComponent(id)}/photo`);
  },
  listBackups(): Promise<{ backups: BackupInfo[] }> {
    return request<{ backups: BackupInfo[] }>('/admin/backups');
  },
  createBackup(): Promise<{ backup: BackupInfo }> {
    return request<{ backup: BackupInfo }>('/admin/backups', { method: 'POST', body: JSON.stringify({}) });
  },
  downloadBackup(id: string): Promise<void> {
    return downloadFile(`/admin/backups/${encodeURIComponent(id)}/download`, `${id}.tar.gz`);
  },

  /* ── صندوق ایمیل سازمانی (اوت‌لوک) ──────────────────────── */

  mailStatus(): Promise<MailStatus> {
    return request<MailStatus>('/mail/status');
  },
  mailAuthUrl(origin = ''): Promise<{ url: string }> {
    const suffix = origin ? `?origin=${encodeURIComponent(origin)}` : '';
    return request<{ url: string }>(`/mail/auth-url${suffix}`);
  },
  mailInbox(top = 20): Promise<MailInbox> {
    return request<MailInbox>(`/mail/messages?top=${top}`);
  },
  mailMessage(id: string): Promise<MailMessageDetail> {
    return request<MailMessageDetail>(`/mail/messages/${encodeURIComponent(id)}`);
  },
  mailMarkRead(id: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/mail/messages/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    });
  },
  mailDisconnect(): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>('/mail/disconnect', { method: 'POST' });
  },

  /* ── ثبت ورود مهمان ─────────────────────────────────────── */

  /** ثبت ورود مهمان توسط کاربر مجاز؛ زمان ورود از ساعت سرور گرفته می‌شود. */
  guestEntry(payload: { fullName: string; plate: string }): Promise<{ visit: GuestVisit }> {
    return request<{ visit: GuestVisit }>('/guest/visits', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  guestVisits(filters: Record<string, string | number>): Promise<GuestVisitPage> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (String(value)) params.set(key, String(value));
    });
    return request<GuestVisitPage>(`/guest/visits?${params.toString()}`);
  },
  guestExit(id: string): Promise<{ visit: GuestVisit }> {
    return request<{ visit: GuestVisit }>(`/guest/visits/${encodeURIComponent(id)}/exit`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  /* ── نسخه ۲٫۰: تردد خودرو با بارکد اختصاصی ──────────────── */

  /** شناسایی خودرو با بارکد؛ جهت تردد و وضعیت فعلی هم برمی‌گردد. */
  securityScan(code: string): Promise<VehicleScanResult> {
    return request<VehicleScanResult>(`/security/scan?code=${encodeURIComponent(code)}`);
  },
  /** ثبت ورود یا خروج؛ جهت و زمان را سرور تعیین می‌کند. */
  securityVehicleVisit(payload: {
    code: string;
    source?: string;
    destination?: string;
    notes?: string;
  }): Promise<VehicleVisitRecordResult> {
    return request<VehicleVisitRecordResult>('/security/vehicle-visits', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  securityVehicleExit(visitId: string): Promise<{ visit: VehicleGateVisit }> {
    return request<{ visit: VehicleGateVisit }>(
      `/security/vehicle-visits/${encodeURIComponent(visitId)}/exit`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  securityVehicleVisits(filters: Record<string, string | number>): Promise<VehicleVisitPage> {
    return request<VehicleVisitPage>(`/security/vehicle-visits${filtersToQuery(filters)}`);
  },
  securityInsideVehicles(): Promise<{ visits: VehicleGateVisit[]; serverTime: string }> {
    return request<{ visits: VehicleGateVisit[]; serverTime: string }>('/security/inside');
  },
  securityVehicleCorrections(
    filters: Record<string, string | number>,
  ): Promise<{ requests: VehicleVisitCorrection[]; serverTime: string }> {
    return request<{ requests: VehicleVisitCorrection[]; serverTime: string }>(
      `/security/correction-requests${filtersToQuery(filters)}`,
    );
  },
  securityCreateVehicleCorrection(
    visitId: string,
    reason: string,
  ): Promise<{ request: VehicleVisitCorrection }> {
    return request<{ request: VehicleVisitCorrection }>(
      `/security/vehicle-visits/${encodeURIComponent(visitId)}/correction-requests`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    );
  },
  securityReviewVehicleCorrection(
    id: string,
    status: 'approved' | 'rejected',
    note: string,
  ): Promise<{ request: VehicleVisitCorrection }> {
    return request<{ request: VehicleVisitCorrection }>(
      `/security/correction-requests/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status, note }) },
    );
  },
  /** تصویر SVG بارکد اختصاصی خودرو (برای نمایش، چاپ و تبدیل به PNG). */
  vehicleBarcode(id: string): Promise<Blob> {
    return authorizedBlob(`/vehicles/${encodeURIComponent(id)}/barcode.svg`);
  },
  vehicleBarcodeSvg(id: string): Promise<string> {
    return authorizedText(`/vehicles/${encodeURIComponent(id)}/barcode.svg`);
  },
  /** برچسب PDF بارکد برای چاپ و نصب روی خودرو. */
  vehicleBarcodePdf(id: string): Promise<Blob> {
    return authorizedBlob(`/vehicles/${encodeURIComponent(id)}/barcode.pdf`);
  },
};
