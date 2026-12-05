-- ═══════════════════════════════════════════════════════════════
--  CHAPAR Fleet — ساخت جدول «ثبت ورود مهمان» (guest_visits)
--  فقط برای اجرای دستی در پنل دیتابیس ابر آروان، و فقط اگر کاربر
--  برنامه اجازه ساخت جدول نداشته باشد.
--
--  ایمنی:
--    • فقط یک CREATE TABLE با IF NOT EXISTS است؛ اگر جدول از قبل
--      وجود داشته باشد هیچ کاری انجام نمی‌شود و داده‌ها دست‌نخورده‌اند.
--    • هیچ DROP، TRUNCATE، DELETE، UPDATE یا ALTER روی جدول‌های
--      موجود ندارد.
--    • پیش از اجرا، نسخه پشتیبان بگیرید (اختیاری؛ این فایل داده‌ای
--      را تغییر نمی‌دهد).
--
--  اجرا: یک‌بار در پنل، روی دیتابیس chapar، بخش «SQL».
--  پس از اجرا، ساختار جدول با «DESCRIBE guest_visits;» بررسی شود.
-- ═══════════════════════════════════════════════════════════════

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
