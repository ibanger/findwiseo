# Database migrations: safe execution guide

## What exists

- `server/migrations/001_init.sql` to `009_admin_support.sql`: applied in filename order. Each file is additive over the previous ones.
- `server/src/db/migrate.js`: applies pending files in filename order and records each one in `schema_migrations`.
- `server/rollback/`: hand-run rollback files for migrations that have one. The runner never reads this folder.

All nine files are applied by the MySQL 8.4 integration suite (`npm run test:db`) on every CI run. Which of them have been applied
to any real database is recorded only in that database's `schema_migrations` table. Check it with `npm run migrate:status`.

## Commands

From `server/`, with `.env` configured:

```bash
npm run migrate:status   # list applied and pending files. Read-only: does not even create schema_migrations.
npm run migrate          # apply pending files
```

Status is read-only, so `migrate:status` is safe to run against any database, including production.

## Before you run it

1. **Use a dedicated database** (`findwiseo`), not one shared with other applications.
2. **Take a backup**, even of an empty database, if one already exists. Skip this only for a brand-new database.
3. **Check the MySQL version.** Requires MySQL 8.0 or later (`SELECT VERSION();`).
4. **Use a migration user with DDL rights** on that database only. The runtime user should not be able to drop tables. Grant the runtime user `SELECT, INSERT, UPDATE, DELETE` on `findwiseo.*`.
5. **Confirm the character set** is `utf8mb4`.

## What the runner guarantees, and what it does not

- It runs files in filename order and never runs a file that is already recorded.
- It holds a named lock (`findwiseo_migrations`), so two runs cannot overlap.
- It stops at the first failing statement and does not record that file.
- **It does not roll back.** MySQL DDL statements (`CREATE`, `ALTER`, `DROP`) commit implicitly, so a wrapper transaction cannot undo them. If a file fails in the middle, the statements before the failure stay applied.

## Recovering from a failed migration

1. Read the error. The message names the file and the first few characters of the failing statement.
2. Check what was created: `SHOW TABLES;`
3. **Development database only:** drop the database, recreate it, and run `npm run migrate` again.
4. **Any database that holds data:** do not re-run blindly. Restore from backup, fix the migration file, and run again on the restored copy first.

## Adding a new migration

- Create `server/migrations/002_description.sql`. Never edit an applied file. Edits to applied files are not detected by the runner, so the database and the file will silently disagree.
- Use one statement per `;` followed by a newline. Do not put a semicolon followed by a newline inside a string literal, because the splitter would cut the statement there.
- Comment lines starting with `--` are ignored.

## Schema notes

- Money is stored as integer minor units (`price_cents`, paise for INR). Never use floats for money.
- `product_offers.source_ref` records which import file and line supplied each price.
- `product_offers.in_stock` has no default. An import must state stock status explicitly.
- Default currency is INR and default country is IN. This was changed in 001 before the first run; a database created from an older draft would need its defaults changed by hand.

## Migration 009: admin panel and support tickets

**What it does (additive only).** It creates `admin_users`, `admin_audit_log`, `support_tickets` and `support_ticket_notes`. It adds
`coupons.verification_status` (default `unverified`), `coupons.verified_at` and `coupons.verified_by_admin_id`, and
`users.status` (default `active`). No existing row is changed in meaning: every customer stays active, and every coupon stays
visible exactly as before.

**Not applied to production.** Apply it only with the owner's approval, after the steps below.

### Before

1. Take a backup and confirm it can be read:
   ```bash
   deploy/backup/backup-mysql.sh findwiseo /srv/findwiseo/shared/backups
   gunzip -t /srv/findwiseo/shared/backups/findwiseo-<stamp>.sql.gz && echo backup readable
   ```
2. `npm run migrate:status` must list `009_admin_support.sql` as the only pending file.
3. Check the MySQL version: `SELECT VERSION();` must be 8.0.19 or later, because the coupon sync uses `INSERT … AS new`. Production
   already runs this sync, so this holds if offer sync works today.

### Apply

Order: the database first, then the code. The 008 code ignores the new tables and columns, so it keeps working after the
migration. The 009 code needs them.

```bash
cd server && npm run migrate        # applies 009 only
npm run migrate:status              # 009 now listed as applied
```

### Check

```sql
SELECT COUNT(*) FROM users WHERE status <> 'active';                    -- expect 0
SELECT COUNT(*) FROM coupons WHERE verification_status <> 'unverified'; -- expect 0
SHOW TABLES LIKE 'admin\_%';                                            -- admin_audit_log, admin_users
SHOW TABLES LIKE 'support\_%';                                          -- support_ticket_notes, support_tickets
```

Then deploy the 009 code, set `ADMIN_JWT_SECRET`, and create the first admin (`docs/ADMIN.md`).

### Roll back

Choose the lightest option that solves the problem:

1. **Code only (preferred).** Redeploy the previous release. The 009 tables and columns stay but are unused, and nothing is lost.
   A later redeploy of the 009 code picks up where it left off.
   The previous code does not read `users.status`, so suspended accounts can sign in while it runs.
2. **Switch the admin API off** without a redeploy: remove `ADMIN_JWT_SECRET` and restart. Every `/api/admin` request then gets 503.
3. **Schema rollback (destructive).** It removes every ticket, note, admin account, audit row, coupon review and suspension.
   - Export what you need first:
     ```bash
     mysqldump --defaults-extra-file=/path/to/backup.my.cnf findwiseo support_tickets support_ticket_notes admin_users admin_audit_log | gzip > 009-data-<stamp>.sql.gz
     ```
   - Then deploy the code from before 009 first, and only then run:
     ```bash
     mysql --defaults-extra-file=/path/to/migration.my.cnf findwiseo < server/rollback/009_admin_support.down.sql
     ```
   - Accounts suspended under 009 can sign in again after this.

   Tested on 12 November 2026 on a throwaway MySQL 8.4 database: migrations 001–009 were applied, test rows were added, and then the
   rollback ran. The schema afterwards was byte-for-byte identical (`SHOW CREATE TABLE` for every table) to a database with only
   001–008 applied, and `npm run migrate` re-applied 009 cleanly.
4. **Full restore** from the backup taken in "Before", if data is damaged. Any data written since that backup is lost.
