# Database migrations: safe execution guide

## What exists

- `server/migrations/001_init.sql`: creates the 12 tables. It is the only migration so far.
- `server/src/db/migrate.js`: applies pending files in filename order and records each one in `schema_migrations`.

Status: **001 has not been applied to any database.** It has been checked for statement splitting (12 statements, one per table) but not run against MySQL, because no MySQL server was available when it was written.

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
