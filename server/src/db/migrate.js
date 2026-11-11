// Applies SQL files in server/migrations in filename order, recording each one once.
//
// Usage:
//   npm run migrate              apply pending migrations
//   npm run migrate -- --status  list applied and pending migrations, change nothing
//
// Safety notes (see docs/MIGRATIONS.md):
// - MySQL DDL statements (CREATE, ALTER, DROP) commit implicitly. A failing migration can leave earlier statements in that file applied.
//   The runner stops at the first failure and does NOT record that file, so it can be fixed and re-run only on a clean database.
// - A named lock prevents two migration runs from executing at the same time.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';
import { splitSqlStatements } from '../utils/sql.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const migrationsDir = path.resolve(here, '../../migrations');
const LOCK_NAME = 'findwiseo_migrations';

export async function listMigrationFiles() {
  return (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
}

// Read-only when create is false: status reporting must not change the database.
export async function getMigrationStatus(connection, { create = true } = {}) {
  if (create) {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename   VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }
  const [[exists]] = await connection.query(
    `SELECT COUNT(*) AS n FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = 'schema_migrations'`,
  );
  const rows = Number(exists.n) === 1 ? (await connection.query('SELECT filename FROM schema_migrations'))[0] : [];
  const applied = new Set(rows.map((row) => row.filename));
  const files = await listMigrationFiles();
  return {
    applied: files.filter((f) => applied.has(f)),
    pending: files.filter((f) => !applied.has(f)),
  };
}

export async function runMigrations({ statusOnly = false, log = console.log } = {}) {
  const connection = await pool.getConnection();
  try {
    if (!statusOnly) {
      const [[lock]] = await connection.query('SELECT GET_LOCK(?, 10) AS acquired', [LOCK_NAME]);
      if (Number(lock.acquired) !== 1) throw new Error('Another migration run holds the lock. Try again later.');
    }

    const status = await getMigrationStatus(connection, { create: !statusOnly });
    if (statusOnly) {
      status.applied.forEach((f) => log(`applied  ${f}`));
      status.pending.forEach((f) => log(`pending  ${f}`));
      return status;
    }

    for (const file of status.pending) {
      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      for (const statement of splitSqlStatements(sql)) {
        try {
          await connection.query(statement);
        } catch (error) {
          throw new Error(`Migration ${file} failed on statement starting "${statement.slice(0, 60)}...": ${error.message}`);
        }
      }
      await connection.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      log(`applied  ${file}`);
    }
    if (status.pending.length === 0) log('No pending migrations.');
    return status;
  } finally {
    if (!statusOnly) await connection.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]).catch(() => {});
    connection.release();
  }
}

// Run directly: node src/db/migrate.js [--status]
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const statusOnly = process.argv.includes('--status');
  runMigrations({ statusOnly })
    .then(() => pool.end())
    .catch((error) => {
      console.error(error.message);
      pool.end().finally(() => process.exit(1));
    });
}
