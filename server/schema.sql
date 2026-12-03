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
  recording_end DATE NOT NULL,
  inspected_at DATETIME NOT NULL,
  inspector_id VARCHAR(64) NOT NULL,
  inspector_name VARCHAR(160) NOT NULL,
  type VARCHAR(16) NOT NULL DEFAULT 'regular',
  reason TEXT NULL,
  notes TEXT NULL,
  result VARCHAR(16) NOT NULL DEFAULT 'passed',
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_inspections_vehicle (vehicle_id, inspected_at),
  KEY idx_inspections_date (inspected_at),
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
