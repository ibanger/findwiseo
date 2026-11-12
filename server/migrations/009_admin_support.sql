-- FINDWISEO 009: admin panel, support tickets, coupon verification and account status (MySQL 8.0+)
-- Additive only: new tables and new columns with defaults. No existing row changes meaning:
--   * every existing user stays 'active';
--   * every existing coupon is 'unverified' (it was never checked by a person) and stays visible exactly as before.

-- People who operate FINDWISEO. Separate from customer accounts: separate table, password, cookie and secret.
-- Roles are fixed in code (server/src/services/admin/rbac.js); each role maps to a list of permissions there.
CREATE TABLE admin_users (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email           VARCHAR(255) NOT NULL,
  display_name    VARCHAR(120) NOT NULL,
  password_hash   VARCHAR(255) NOT NULL,
  role            ENUM('super_admin','operations_admin','product_manager','support_agent','analyst') NOT NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  session_version INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Raised on role change, deactivation or password change: older admin sessions stop working',
  last_login_at   TIMESTAMP NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admin_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every change made through the admin API, and every admin sign-in. Rows are never updated or deleted by the app.
CREATE TABLE admin_audit_log (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id    INT UNSIGNED NULL,
  action      VARCHAR(64) NOT NULL,
  target_type VARCHAR(40) NULL,
  target_id   VARCHAR(64) NULL,
  details     JSON NULL,
  ip_hash     CHAR(64) NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_created (created_at),
  KEY idx_audit_admin_created (admin_id, created_at),
  KEY idx_audit_target (target_type, target_id),
  CONSTRAINT fk_audit_admin FOREIGN KEY (admin_id) REFERENCES admin_users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Contact-form messages, stored so that complaints, privacy requests and legal notices can be tracked to a resolution.
-- (Until now they were only emailed to CONTACT_INBOX; that email is still sent.)
CREATE TABLE support_tickets (
  id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  topic             ENUM('general','partnership','privacy','grievance','legal') NOT NULL DEFAULT 'general',
  name              VARCHAR(120) NOT NULL,
  email             VARCHAR(255) NOT NULL,
  message           TEXT NOT NULL,
  user_id           BIGINT UNSIGNED NULL COMMENT 'Set when the sender was signed in',
  status            ENUM('open','in_progress','resolved','closed') NOT NULL DEFAULT 'open',
  assigned_admin_id INT UNSIGNED NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  resolved_at       TIMESTAMP NULL,
  KEY idx_tickets_status_created (status, created_at),
  KEY idx_tickets_topic_status (topic, status),
  KEY idx_tickets_email (email),
  CONSTRAINT fk_tickets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_tickets_admin FOREIGN KEY (assigned_admin_id) REFERENCES admin_users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Internal notes on a ticket. Never shown to the person who wrote in.
CREATE TABLE support_ticket_notes (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id  BIGINT UNSIGNED NOT NULL,
  admin_id   INT UNSIGNED NULL,
  note       TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notes_ticket (ticket_id, created_at),
  CONSTRAINT fk_notes_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets (id) ON DELETE CASCADE,
  CONSTRAINT fk_notes_admin FOREIGN KEY (admin_id) REFERENCES admin_users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Coupon review by a person. The network sync never sets 'verified'; it resets a verified coupon to 'unverified'
-- when the network changes its code, description or dates. 'rejected' hides the coupon from the public Deals page
-- and survives later syncs.
ALTER TABLE coupons
  ADD COLUMN verification_status ENUM('unverified','verified','rejected') NOT NULL DEFAULT 'unverified',
  ADD COLUMN verified_at TIMESTAMP NULL,
  ADD COLUMN verified_by_admin_id INT UNSIGNED NULL,
  ADD KEY idx_coupons_verification (verification_status),
  ADD CONSTRAINT fk_coupons_verified_by FOREIGN KEY (verified_by_admin_id) REFERENCES admin_users (id) ON DELETE SET NULL;

-- Customer account status. A suspended account cannot sign in, and its existing sessions stop working.
ALTER TABLE users
  ADD COLUMN status ENUM('active','suspended') NOT NULL DEFAULT 'active' AFTER session_version,
  ADD KEY idx_users_status (status);
