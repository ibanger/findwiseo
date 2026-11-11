-- FINDWISEO 006: account security, price-alert notifications, markets and exchange rates (MySQL 8.0+)
-- Additive only. Adds columns with safe defaults and new tables. No existing row is removed, and no data is inserted.

-- Email verification, and a counter that invalidates every existing session (password reset, account deletion).
ALTER TABLE users
  ADD COLUMN email_verified_at TIMESTAMP NULL AFTER display_name,
  ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Sessions signed with an older version are rejected';

-- One-time tokens for email verification and password reset. Only a SHA-256 hash of each token is stored.
CREATE TABLE auth_tokens (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     BIGINT UNSIGNED NOT NULL,
  purpose     ENUM('verify_email','reset_password') NOT NULL,
  token_hash  CHAR(64) NOT NULL,
  expires_at  TIMESTAMP NOT NULL,
  used_at     TIMESTAMP NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_auth_tokens_hash (token_hash),
  KEY idx_auth_tokens_user_purpose (user_id, purpose),
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Price alerts: the currency of the target, and what was last notified, so a shopper is emailed once per drop.
-- Existing alerts were created in the launch market currency, which is what the default records.
ALTER TABLE price_alerts
  ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'INR' AFTER target_price_cents,
  ADD COLUMN last_notified_at TIMESTAMP NULL,
  ADD COLUMN last_notified_price_cents INT UNSIGNED NULL;

-- Outbox delivery: explicit recipient (for messages not tied to a user), kind, and retry bookkeeping.
ALTER TABLE notification_outbox
  ADD COLUMN recipient VARCHAR(255) NULL AFTER user_id,
  ADD COLUMN kind VARCHAR(40) NULL AFTER channel,
  ADD COLUMN attempts INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN last_error VARCHAR(500) NULL,
  ADD COLUMN next_attempt_at TIMESTAMP NULL,
  ADD KEY idx_outbox_due (status, next_attempt_at);

-- The market a retailer sells to (ISO 3166-1 alpha-2). NULL means "not specified" and is treated as the launch
-- market (DEFAULT_COUNTRY), so existing retailers keep appearing exactly as before.
ALTER TABLE retailers
  ADD COLUMN country CHAR(2) NULL AFTER website_url,
  ADD KEY idx_retailers_country (country);

-- Euro reference exchange rates published by the European Central Bank, used ONLY for labelled estimates.
-- Never used for stored prices, ranking or price alerts.
CREATE TABLE exchange_rates (
  currency    CHAR(3) NOT NULL,
  rate_date   DATE NOT NULL,
  per_eur     DECIMAL(18,6) NOT NULL COMMENT 'Units of this currency per 1 EUR',
  source      VARCHAR(40) NOT NULL DEFAULT 'ECB',
  fetched_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (currency, rate_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
