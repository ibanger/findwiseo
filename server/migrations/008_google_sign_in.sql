-- FINDWISEO 008: Google Sign-In (MySQL 8.0+)
-- Additive only. Two columns and a unique index on users. No existing row is changed: every existing account keeps
-- its password (password_login_enabled defaults to 1) and has no Google link (google_sub NULL).

-- google_sub: Google's permanent account identifier (the ID token "sub" claim, at most 255 ASCII characters).
-- Google's guidance: use sub, never the email address, as the identifier. NULL for accounts not linked to Google.
-- password_login_enabled: 0 for accounts created through Google (they have no password the user knows) and for
-- unconfirmed accounts whose password was disabled when Google proved ownership of the address.
-- Setting a password through "Forgot password" turns it back on.
ALTER TABLE users
  ADD COLUMN google_sub VARCHAR(255) NULL AFTER email,
  ADD COLUMN password_login_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER password_hash,
  ADD UNIQUE KEY uq_users_google_sub (google_sub);
