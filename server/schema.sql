-- ═══════════════════════════════════════════════════════════════
--  CHAPAR Fleet — schema (MySQL 8 / MariaDB 10.4+)
--  همه جدول‌ها utf8mb4 هستند تا فارسی درست ذخیره شود.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL,
  username VARCHAR(64) NOT NULL,
  email VARCHAR(160) NOT NULL DEFAULT '',
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  role_id VARCHAR(32) NOT NULL,
  phone VARCHAR(40) NOT NULL DEFAULT '',
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL,
  last_login_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  KEY idx_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vehicles (
  id VARCHAR(64) NOT NULL,
  plate_left VARCHAR(2) NOT NULL,
  plate_letter VARCHAR(4) NOT NULL,
  plate_right VARCHAR(3) NOT NULL,
  plate_region VARCHAR(2) NOT NULL,
  driver_name VARCHAR(160) NOT NULL,
  owner_name VARCHAR(160) NOT NULL,
  camera_asset VARCHAR(64) NOT NULL,
  gps_asset VARCHAR(64) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  notes TEXT NULL,
  created_at DATETIME NOT NULL,
  created_by VARCHAR(160) NOT NULL DEFAULT '',
  archived_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_vehicles_plate (plate_left, plate_letter, plate_right, plate_region),
  KEY idx_vehicles_driver (driver_name),
  KEY idx_vehicles_assets (camera_asset, gps_asset)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inspections (
  id VARCHAR(64) NOT NULL,
  vehicle_id VARCHAR(64) NOT NULL,
  plate_snapshot VARCHAR(64) NOT NULL,
  driver_snapshot VARCHAR(160) NOT NULL,
  camera VARCHAR(16) NOT NULL DEFAULT 'ok',
  gps VARCHAR(16) NOT NULL DEFAULT 'na',
  fire_extinguisher VARCHAR(16) NOT NULL DEFAULT 'ok',
  lights VARCHAR(16) NOT NULL DEFAULT 'ok',
  shift CHAR(1) NOT NULL,
  recording_start DATE NOT NULL,
  recording_start_time TIME NULL,
  recording_end DATE NOT NULL,
  recording_end_time TIME NULL,
  inspected_at DATETIME NOT NULL,
  inspector_id VARCHAR(64) NOT NULL,
  inspector_name VARCHAR(160) NOT NULL,
  type VARCHAR(16) NOT NULL DEFAULT 'regular',
  reason TEXT NULL,
  notes TEXT NULL,
  result VARCHAR(16) NOT NULL DEFAULT 'passed',
  created_at DATETIME NOT NULL,
  deleted_at DATETIME NULL,
  deleted_by_id VARCHAR(64) NULL,
  deleted_by_name VARCHAR(160) NULL,
  PRIMARY KEY (id),
  KEY idx_inspections_vehicle (vehicle_id, inspected_at),
  KEY idx_inspections_date (inspected_at),
  KEY idx_inspections_deleted (deleted_at, inspected_at),
  CONSTRAINT fk_inspections_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_logs (
  id VARCHAR(64) NOT NULL,
  at DATETIME NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  user_name VARCHAR(160) NOT NULL,
  action VARCHAR(48) NOT NULL,
  description TEXT NOT NULL,
  entity_type VARCHAR(24) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_logs_at (at),
  KEY idx_logs_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id VARCHAR(64) NOT NULL,
  actor_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(160) NOT NULL,
  operation VARCHAR(16) NOT NULL,
  entity_type VARCHAR(32) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  before_data LONGTEXT NULL,
  after_data LONGTEXT NULL,
  reason TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_admin_audit_time (created_at),
  KEY idx_admin_audit_actor (actor_id, created_at),
  KEY idx_admin_audit_entity (entity_type, entity_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id VARCHAR(32) NOT NULL,
  permission VARCHAR(48) NOT NULL,
  PRIMARY KEY (role_id, permission)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
  id TINYINT NOT NULL DEFAULT 1,
  company_name VARCHAR(160) NOT NULL DEFAULT '',
  system_name VARCHAR(160) NOT NULL DEFAULT '',
  logo_data_url MEDIUMTEXT NULL,
  logo_letter VARCHAR(4) NOT NULL DEFAULT 'چ',
  primary_color VARCHAR(9) NOT NULL DEFAULT '#0e2b4d',
  accent_color VARCHAR(9) NOT NULL DEFAULT '#3d84c6',
  theme_mode VARCHAR(8) NOT NULL DEFAULT 'light',
  density VARCHAR(12) NOT NULL DEFAULT 'comfortable',
  seo_title VARCHAR(180) NOT NULL DEFAULT '',
  seo_description VARCHAR(320) NOT NULL DEFAULT '',
  seo_keywords VARCHAR(500) NOT NULL DEFAULT '',
  canonical_url VARCHAR(512) NOT NULL DEFAULT 'https://chaparcheck.me/',
  seo_image_url VARCHAR(1000) NOT NULL DEFAULT '',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- توکن‌های اوت‌لوک هر کاربر؛ مقادیر access_token و refresh_token
-- با AES-256-GCM رمزنگاری می‌شوند و گذرواژه ایمیل ذخیره نمی‌شود.
CREATE TABLE IF NOT EXISTS mail_accounts (
  user_id VARCHAR(64) NOT NULL,
  account_email VARCHAR(160) NOT NULL DEFAULT '',
  access_token MEDIUMTEXT NULL,
  refresh_token MEDIUMTEXT NULL,
  scope VARCHAR(255) NOT NULL DEFAULT '',
  expires_at DATETIME NULL,
  connected_at DATETIME NOT NULL,
  last_sync_at DATETIME NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_mail_accounts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- افزونه‌های افزایشی حراست، تردد، اعلان داخلی و فراداده تصاویر؛ فایل تصویر خارج از MySQL نگهداری می‌شود.
CREATE TABLE IF NOT EXISTS security_lines (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  division VARCHAR(120) NOT NULL DEFAULT '',
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_by_id VARCHAR(64) NOT NULL DEFAULT '',
  created_by_name VARCHAR(160) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_security_lines_active (active, division)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS security_shifts (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  start_time CHAR(5) NOT NULL,
  end_time CHAR(5) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_security_shifts_active (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS security_gate_events (
  id VARCHAR(64) NOT NULL,
  plate VARCHAR(32) NOT NULL,
  vehicle_id VARCHAR(64) NULL,
  direction VARCHAR(8) NOT NULL,
  line_id VARCHAR(64) NULL,
  shift_id VARCHAR(64) NULL,
  division VARCHAR(120) NOT NULL DEFAULT '',
  driver_name VARCHAR(160) NOT NULL DEFAULT '',
  carrier VARCHAR(160) NOT NULL DEFAULT '',
  cargo VARCHAR(200) NOT NULL DEFAULT '',
  source VARCHAR(120) NOT NULL DEFAULT '',
  destination VARCHAR(120) NOT NULL DEFAULT '',
  route VARCHAR(200) NOT NULL DEFAULT '',
  xray_status VARCHAR(16) NOT NULL DEFAULT 'pending',
  occurred_at DATETIME NOT NULL,
  notes TEXT NULL,
  created_by_id VARCHAR(64) NOT NULL,
  created_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_security_events_plate (plate, occurred_at),
  KEY idx_security_events_time (occurred_at),
  KEY idx_security_events_direction (direction, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS security_violations (
  id VARCHAR(64) NOT NULL,
  plate VARCHAR(32) NOT NULL,
  vehicle_id VARCHAR(64) NULL,
  violation_type VARCHAR(120) NOT NULL,
  severity VARCHAR(16) NOT NULL DEFAULT 'medium',
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  details TEXT NOT NULL,
  reported_by_id VARCHAR(64) NOT NULL,
  reported_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_security_violations_plate (plate, created_at),
  KEY idx_security_violations_status (status, severity, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS internal_notifications (
  id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  title VARCHAR(180) NOT NULL,
  body VARCHAR(500) NOT NULL DEFAULT '',
  entity_type VARCHAR(32) NOT NULL DEFAULT '',
  entity_id VARCHAR(64) NOT NULL DEFAULT '',
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_notifications_user (user_id, read_at, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vehicle_photos (
  id VARCHAR(64) NOT NULL,
  vehicle_id VARCHAR(64) NOT NULL,
  file_name VARCHAR(180) NOT NULL,
  mime_type VARCHAR(32) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  uploaded_by_id VARCHAR(64) NOT NULL,
  uploaded_by_name VARCHAR(160) NOT NULL,
  uploaded_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_vehicle_photos_latest (vehicle_id, uploaded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- پیوست‌های تصویری رخداد و تخلف حراست، با فایل‌های امن در UPLOAD_DIR.
CREATE TABLE IF NOT EXISTS security_attachments (
  id VARCHAR(64) NOT NULL,
  entity_type VARCHAR(16) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  file_name VARCHAR(180) NOT NULL,
  mime_type VARCHAR(32) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  uploaded_by_id VARCHAR(64) NOT NULL,
  uploaded_by_name VARCHAR(160) NOT NULL,
  uploaded_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_security_attachments_entity (entity_type, entity_id, uploaded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── ماژول ثبت ورود مهمان ────────────────────────────────────────
-- هر مراجعه یک رکورد مستقل است و سوابق قبلی هیچ‌گاه بازنویسی نمی‌شوند.
-- ستون open_plate فقط تا زمانی که خودرو داخل مجموعه است مقدار دارد؛
-- کلید یگانه آن از ثبت هم‌زمان دو ورود باز با یک پلاک جلوگیری می‌کند
-- و با ثبت خروج، مقدار آن NULL می‌شود تا مراجعه بعدی قابل ثبت باشد.
CREATE TABLE IF NOT EXISTS guest_visits (
  id VARCHAR(64) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  plate_key VARCHAR(32) NOT NULL,
  plate_text VARCHAR(80) NOT NULL DEFAULT '',
  plate_left VARCHAR(4) NOT NULL DEFAULT '',
  plate_letter VARCHAR(4) NOT NULL DEFAULT '',
  plate_right VARCHAR(4) NOT NULL DEFAULT '',
  plate_region VARCHAR(4) NOT NULL DEFAULT '',
  entry_at DATETIME NOT NULL,
  exit_at DATETIME NULL,
  exit_by_id VARCHAR(64) NULL,
  exit_by_name VARCHAR(160) NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'guest',
  open_plate VARCHAR(32) NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_guest_visits_open_plate (open_plate),
  KEY idx_guest_visits_plate (plate_key, entry_at),
  KEY idx_guest_visits_entry (entry_at),
  KEY idx_guest_visits_exit (exit_at),
  KEY idx_guest_visits_name (full_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- ── درخواست ثبت‌نام مهمان (جدا از گزارش ورود و خروج خودرو) ───────
-- هر درخواست مستقل است؛ فقط یک درخواست در انتظار برای هر کد ملی و تاریخ مراجعه مجاز است.
CREATE TABLE IF NOT EXISTS guest_registration_requests (
  id VARCHAR(64) NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  national_id CHAR(10) NOT NULL,
  mobile VARCHAR(16) NOT NULL,
  organization VARCHAR(160) NOT NULL,
  visit_reason VARCHAR(1000) NOT NULL,
  host_unit VARCHAR(160) NOT NULL,
  visit_date DATE NOT NULL,
  visit_time TIME NOT NULL,
  notes VARCHAR(2000) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  pending_key VARCHAR(32) NULL,
  reviewed_by_id VARCHAR(64) NULL,
  reviewed_by_name VARCHAR(160) NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_guest_registration_pending (pending_key),
  KEY idx_guest_registration_status_date (status, visit_date),
  KEY idx_guest_registration_national_date (national_id, visit_date),
  KEY idx_guest_registration_mobile (mobile),
  KEY idx_guest_registration_name (last_name, first_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- ── نسخه ۲٫۰ — ثبت تردد خودرو با بارکد اختصاصی ─────────────────
-- هر خودرو یک شناسه بارکد یکتا در ستون vehicles.barcode_token دارد.
-- هر رکورد تردد یک «بار حضور» است: ورود، و خروج همان بار.
-- رکورد پس از ثبت قطعی است: حذف و ویرایش آن حتی برای مدیر سامانه
-- با تریگرهای دیتابیس (در migrate.mjs) مسدود می‌شود.
-- ستون open_vehicle فقط تا زمانی که خودرو داخل مجموعه است مقدار
-- دارد؛ کلید یگانه آن از ثبت دو ورود باز برای یک خودرو جلوگیری
-- می‌کند و با ثبت خروج NULL می‌شود.
CREATE TABLE IF NOT EXISTS vehicle_gate_visits (
  id VARCHAR(64) NOT NULL,
  vehicle_id VARCHAR(64) NOT NULL,
  barcode_token VARCHAR(48) NOT NULL,
  plate_text VARCHAR(80) NOT NULL DEFAULT '',
  plate_left VARCHAR(4) NOT NULL DEFAULT '',
  plate_letter VARCHAR(4) NOT NULL DEFAULT '',
  plate_right VARCHAR(4) NOT NULL DEFAULT '',
  plate_region VARCHAR(4) NOT NULL DEFAULT '',
  driver_name VARCHAR(160) NOT NULL DEFAULT '',
  owner_name VARCHAR(160) NOT NULL DEFAULT '',
  entry_at DATETIME NOT NULL,
  exit_at DATETIME NULL,
  source VARCHAR(120) NOT NULL DEFAULT '',
  destination VARCHAR(120) NOT NULL DEFAULT '',
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  entry_by_id VARCHAR(64) NOT NULL,
  entry_by_name VARCHAR(160) NOT NULL,
  exit_by_id VARCHAR(64) NULL,
  exit_by_name VARCHAR(160) NULL,
  open_vehicle VARCHAR(64) NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vehicle_gate_visits_open (open_vehicle),
  KEY idx_vehicle_gate_visits_vehicle (vehicle_id, entry_at),
  KEY idx_vehicle_gate_visits_entry (entry_at),
  KEY idx_vehicle_gate_visits_exit (exit_at),
  KEY idx_vehicle_gate_visits_plate (plate_text)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- درخواست اصلاح رکورد تردد؛ خود رکورد اصلی هیچ‌گاه تغییر نمی‌کند
-- و فقط درخواست با دلیل و تاریخچه بررسی نگهداری می‌شود.
CREATE TABLE IF NOT EXISTS vehicle_visit_correction_requests (
  id VARCHAR(64) NOT NULL,
  visit_id VARCHAR(64) NOT NULL,
  reason VARCHAR(2000) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  requested_by_id VARCHAR(64) NOT NULL,
  requested_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME NOT NULL,
  reviewed_by_id VARCHAR(64) NULL,
  reviewed_by_name VARCHAR(160) NULL,
  reviewed_at DATETIME NULL,
  review_note VARCHAR(1000) NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY idx_vehicle_visit_corrections_status (status, created_at),
  KEY idx_vehicle_visit_corrections_visit (visit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
