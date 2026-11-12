-- Rollback for migration 009_admin_support.sql. NOT run by `npm run migrate`: this folder is outside server/migrations.
--
-- DESTRUCTIVE: deletes every support ticket, ticket note, admin account and audit-log row, and every coupon review and
-- account suspension. Export what you need first (see docs/MIGRATIONS.md, "Migration 009").
--
-- Order matters:
--   1. Deploy the application code from BEFORE migration 009 first. The 009 code reads these tables and columns and would
--      fail without them.
--   2. Then run this file against the database, as the migration user:
--        mysql --defaults-extra-file=/path/to/migration.my.cnf findwiseo < server/rollback/009_admin_support.down.sql
--
-- Effect of losing users.status: suspended customers can sign in again. Re-check them before rolling back.

ALTER TABLE users
  DROP KEY idx_users_status,
  DROP COLUMN status;

ALTER TABLE coupons
  DROP FOREIGN KEY fk_coupons_verified_by;

ALTER TABLE coupons
  DROP KEY idx_coupons_verification,
  DROP COLUMN verified_by_admin_id,
  DROP COLUMN verified_at,
  DROP COLUMN verification_status;

DROP TABLE support_ticket_notes;
DROP TABLE support_tickets;
DROP TABLE admin_audit_log;
DROP TABLE admin_users;

DELETE FROM schema_migrations WHERE filename = '009_admin_support.sql';
