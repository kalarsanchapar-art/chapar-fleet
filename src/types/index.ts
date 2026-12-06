/* ─────────────────────────────────────────────────────────────
   CHAPAR Fleet — Domain types
   ───────────────────────────────────────────────────────────── */

export type RoleId = 'admin' | 'manager' | 'inspector' | 'viewer' | 'guard';

export type Permission =
  | 'dashboard.view'
  | 'vehicles.view'
  | 'vehicles.manage'
  | 'inspections.view'
  | 'inspections.create'
  | 'plate.view'
  | 'schedule.view'
  | 'reports.view'
  | 'reports.export'
  | 'mail.view'
  | 'admin.users'
  | 'admin.roles'
  | 'admin.logs'
  | 'admin.settings'
  | 'admin.backup'
  | 'security.view'
  | 'security.events.manage'
  | 'security.lines.manage'
  | 'security.violations.manage'
  | 'security.review'
  | 'guest.view'
  | 'guest.entry'
  | 'guest.exit';


export type RolePermissions = Record<RoleId, Permission[]>;

/** حالت نمایش: روشن، تاریک یا هماهنگ با تنظیمات سیستم‌عامل */
export type ThemeMode = 'light' | 'dark' | 'auto';

/** تراکم چیدمان: راحت (لمسی) یا فشرده (دسکتاپ) */
export type Density = 'comfortable' | 'compact';

export interface User {
  id: string;
  username: string;
  /** نشانی ایمیل سازمانی؛ ورود با ایمیل هم امکان‌پذیر است */
  email: string;
  password: string; // demo only — a real deployment authenticates on the server
  fullName: string;
  roleId: RoleId;
  phone: string;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

/** Iranian licence plate, stored as four discrete segments. */
export interface Plate {
  /** two digits, e.g. "12" */
  left: string;
  /** one Persian letter, e.g. "ب" */
  letter: string;
  /** three digits, e.g. "345" */
  right: string;
  /** two-digit Iran region code, e.g. "11" */
  region: string;
}

export interface Vehicle {
  id: string;
  /** شناسه بارکد اختصاصی خودرو؛ یک‌بار ساخته می‌شود و تغییر نمی‌کند. */
  barcode?: string;
  plate: Plate;
  driverName: string;
  ownerName: string;
  cameraAsset: string;
  gpsAsset: string;
  active: boolean;
  notes: string;
  createdAt: string;
  createdBy: string;
  /** تاریخ بایگانی؛ اگر مقدار داشته باشد خودرو از فهرست کاری خارج شده است. */
  archivedAt?: string | null;
}

export type EquipmentStatus = 'ok' | 'faulty' | 'missing' | 'na';

export type Shift = 'A' | 'B' | 'C';

export type InspectionType = 'regular' | 'early';

export type InspectionResult = 'passed' | 'failed';

/** Inspection records remain stored permanently; confidential administration uses soft deletion. */
export interface Inspection {
  id: string;
  vehicleId: string;
  /** snapshots, so history stays truthful even if the vehicle record changes */
  plateSnapshot: string;
  driverSnapshot: string;
  camera: EquipmentStatus;
  /** فقط برای سابقه‌های قدیمی؛ وضعیت ردیاب بررسی نمی‌شود و همیشه «na» است. */
  gps?: EquipmentStatus;
  fireExtinguisher: EquipmentStatus;
  lights: EquipmentStatus;
  shift: Shift;
  recordingStart: string; // date key: YYYY-MM-DD
  recordingStartTime?: string; // optional for legacy records: HH:mm:ss
  recordingEnd: string; // date key: YYYY-MM-DD
  recordingEndTime?: string; // optional for legacy records: HH:mm:ss
  inspectedAt: string; // ISO datetime
  inspectorId: string;
  inspectorName: string;
  type: InspectionType;
  /** mandatory whenever the inspection is early or an extra same-day one */
  reason: string;
  notes: string;
  result: InspectionResult;
  createdAt: string;
  deletedAt?: string | null;
  deletedById?: string | null;
  deletedByName?: string | null;
}

export type InspectionAuditOperation = 'create' | 'edit' | 'delete' | 'restore';

export interface InspectionAuditEntry {
  id: string;
  actorId: string;
  actorName: string;
  operation: InspectionAuditOperation;
  entityType: 'inspection';
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string;
  at: string;
}

export interface InspectionPage {
  inspections: Inspection[];
  total: number;
  page: number;
  pageSize: number;
}

export interface InspectionAuditPage {
  entries: InspectionAuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  users: Array<{ id: string; name: string }>;
}

export type ActivityAction =
  | 'inspection.create'
  | 'vehicle.create'
  | 'vehicle.update'
  | 'vehicle.archive'
  | 'user.create'
  | 'user.update'
  | 'role.update'
  | 'auth.login'
  | 'auth.logout'
  | 'auth.failed'
  | 'report.export'
  | 'settings.update'
  | 'mail.connect'
  | 'mail.disconnect'
  | 'security.event'
  | 'security.violation'
  | 'security.violation.status'
  | 'security.line'
  | 'security.shift'
  | 'security.attachment'
  | 'security.vehicle.entry'
  | 'security.vehicle.exit'
  | 'security.vehicle.correction'
  | 'security.vehicle.correction.review'
  | 'vehicle.photo'
  | 'vehicle.import'
  | 'guest.entry'
  | 'guest.exit'
  | 'guest.registration.status'
  | 'backup.create';


export interface ActivityLog {
  id: string;
  at: string; // ISO datetime
  userId: string;
  userName: string;
  action: ActivityAction;
  description: string;
  entityType:
    | 'inspection'
    | 'vehicle'
    | 'user'
    | 'role'
    | 'session'
    | 'report'
    | 'settings'
    | 'mail'
    | 'security'
    | 'vehicle_import'
    | 'guest'
    | 'guest_registration'
    | 'backup';

  entityId: string;
}

export interface Database {
  version: number;
  settings: AppSettings;
  vehicles: Vehicle[];
  inspections: Inspection[];
  users: User[];
  logs: ActivityLog[];
  permissions: RolePermissions;
  seededAt: string;
}

export interface Session {
  userId: string;
  at: string;
}

/** هویت سازمانی و پوسته‌ای که مدیر سامانه می‌تواند شخصی‌سازی کند. */
export interface AppSettings {
  companyName: string;
  systemName: string;
  /** لوگوی بارگذاری‌شده به‌صورت data URL؛ در صورت خالی بودن، نشان متنی نمایش داده می‌شود. */
  logoDataUrl: string;
  logoLetter: string;
  primaryColor: string;
  accentColor: string;
  themeMode: ThemeMode;
  density: Density;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  canonicalUrl: string;
  seoImageUrl: string;
}

/* ── صندوق ایمیل سازمانی (اتصال به اوت‌لوک) ─────────────────── */

export interface MailStatus {
  /** آیا سرور با تنظیمات اپلیکیشن مایکروسافت پیکربندی شده است */
  configured: boolean;
  /** نام متغیرهای .env که خالی هستند (برای راهنمای راه‌اندازی) */
  missing?: string[];
  /** آدرس بازگشتی که باید دقیقاً در پرتال Azure ثبت شود */
  redirectUri?: string;
  suggestedRedirect?: string;
  tenant?: string;
  appOrigin?: string;
  scopes?: string[];
  connected: boolean;
  accountEmail: string;
  connectedAt?: string;
  unreadCount: number;
  /** پیام راهنمای خطا یا هشدار، در صورت وجود */
  message?: string;
}

export interface MailMessage {
  id: string;
  subject: string;
  fromName: string;
  fromAddress: string;
  receivedAt: string;
  preview: string;
  isRead: boolean;
  hasAttachments: boolean;
  webLink: string;
}

export interface MailMessageDetail extends MailMessage {
  bodyText: string;
  toRecipients: string[];
}

export interface MailInbox {
  configured: boolean;
  connected: boolean;
  accountEmail: string;
  unreadCount: number;
  messages: MailMessage[];
  message?: string;
}



export type SecurityDirection = 'entry' | 'exit';
export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';

export interface SecurityLine {
  id: string;
  name: string;
  division: string;
  active: boolean;
}

export interface SecurityShift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  active: boolean;
}

export type SecurityXrayStatus = 'pending' | 'clear' | 'flagged' | 'not_required';

export interface SecurityAttachment {
  id: string;
  entityType: 'event' | 'violation';
  entityId: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName: string;
  uploadedAt: string;
}

export interface SecurityGateEvent {
  id: string;
  plate: string;
  vehicleId: string;
  direction: SecurityDirection;
  lineId: string;
  shiftId: string;
  division: string;
  driverName: string;
  carrier: string;
  cargo: string;
  source: string;
  destination: string;
  route: string;
  xrayStatus: SecurityXrayStatus;
  occurredAt: string;
  notes: string;
  attachments: SecurityAttachment[];
  createdByName: string;
  createdAt: string;
}

export interface SecurityViolation {
  id: string;
  plate: string;
  vehicleId: string;
  type: string;
  severity: SecuritySeverity;
  status: 'open' | 'closed';
  details: string;
  attachments: SecurityAttachment[];
  reportedByName: string;
  createdAt: string;
}

export interface SecurityNotification {
  id: string;
  title: string;
  body: string;
  entityType: string;
  entityId: string;
  readAt: string | null;
  createdAt: string;
}

export interface SecurityHistoryItem {
  id: string;
  at: string;
  userName: string;
  action: string;
  description: string;
  entityId: string;
}

export interface SecurityBootstrap {
  lines: SecurityLine[];
  shifts: SecurityShift[];
  events: SecurityGateEvent[];
  violations: SecurityViolation[];
  notifications: SecurityNotification[];
  history: SecurityHistoryItem[];
}

export interface SecurityEventPage {
  events: SecurityGateEvent[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SecurityVehicle {
  id: string;
  plate: Plate;
  driverName: string;
  ownerName: string;
  cameraAsset: string;
  gpsAsset: string;
  active: boolean;
  photoCount: number;
}

export interface BackupInfo {
  id: string;
  createdAt: string;
  fileCount?: number;
  sizeBytes?: number;
  photos?: { metadataRows: number; copiedFiles: number; missing: string[] };
}

/* ── ثبت ورود مهمان ─────────────────────────────────────────── */

/** خودروی مهمان و وضعیت حضور آن در مجموعه */
export interface GuestVisit {
  id: string;
  fullName: string;
  plate: Plate;
  /** پلاک استانداردشده برای نمایش، مثل «12 ب 345 — ایران 11» */
  plateText: string;
  /** زمان ورود؛ همیشه از ساعت سرور و به وقت تهران */
  entryAt: string;
  exitAt: string | null;
  status: 'inside' | 'exited';
  /** مدت حضور به دقیقه؛ برای خودروهای داخل مجموعه خالی است */
  durationMinutes: number | null;
  exitByName: string;
  createdAt: string;
}

export interface GuestVisitStats {
  /** تعداد خودروهای مهمان حاضر در مجموعه (بدون اعمال فیلتر) */
  insideCount: number;
  entriesInRange: number;
  exitsInRange: number;
}

export interface GuestVisitPage {
  visits: GuestVisit[];
  total: number;
  page: number;
  pageSize: number;
  stats: GuestVisitStats;
}





/* ── نسخه ۲٫۰ — تردد خودرو با بارکد اختصاصی ─────────────────── */

/** وضعیت حضور خودرو: داخل مجموعه یا خارج آن */
export type VehicleVisitStatus = 'inside' | 'exited';

/** وضعیت خودرو نسبت به محوطه پیش از ثبت تردد بعدی */
export type VehiclePresenceState = 'inside' | 'outside';

/** خودرویی که با اسکن بارکد شناسایی شده است */
export interface SecurityVehicleCard {
  id: string;
  barcode: string;
  plate: Plate;
  /** پلاک استانداردشده برای نمایش و چاپ، مثل «۱۲ ب ۳۴۵ — ایران ۱۱» */
  plateText: string;
  driverName: string;
  ownerName: string;
  active: boolean;
  photoCount: number;
}

/** یک بار حضور خودرو: ورود و خروج همان مراجعه */
export interface VehicleGateVisit {
  id: string;
  vehicleId: string;
  barcode: string;
  plate: Plate;
  plateText: string;
  driverName: string;
  ownerName: string;
  /** زمان ورود؛ همیشه از ساعت سرور */
  entryAt: string;
  /** زمان خروج؛ تا وقتی خودرو داخل مجموعه است خالی است */
  exitAt: string | null;
  status: VehicleVisitStatus;
  durationMinutes: number | null;
  source: string;
  destination: string;
  notes: string;
  entryByName: string;
  exitByName: string;
}

/** نتیجه اسکن بارکد؛ جهت تردد از وضعیت فعلی خودرو تعیین می‌شود */
export interface VehicleScanResult {
  vehicle: SecurityVehicleCard;
  state: VehiclePresenceState;
  openVisit: VehicleGateVisit | null;
  lastVisit: VehicleGateVisit | null;
  /** مبدأها و مقصدهای پرتکرار برای پیشنهاد در فرم */
  places: { sources: string[]; destinations: string[] };
  serverTime: string;
}

export interface VehicleVisitPage {
  visits: VehicleGateVisit[];
  total: number;
  page: number;
  pageSize: number;
  stats: {
    insideCount: number;
    entriesInRange: number;
    exitsInRange: number;
  };
  serverTime: string;
}

export interface VehicleVisitRecordResult {
  direction: 'entry' | 'exit';
  visit: VehicleGateVisit;
  scan: VehicleScanResult;
}

/** درخواست اصلاح رکورد تردد؛ رکورد اصلی تغییر نمی‌کند */
export interface VehicleVisitCorrection {
  id: string;
  visitId: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedByName: string;
  createdAt: string;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNote: string;
  plateText: string;
  entryAt: string;
  exitAt: string | null;
}
