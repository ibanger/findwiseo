import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db/pool.js';
import { getMigrationStatus } from '../db/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const version = JSON.parse(fs.readFileSync(path.resolve(here, '../../package.json'), 'utf8')).version;
const startedAt = new Date().toISOString();

// Readiness for load balancers and deploy scripts. Read-only: the migration check never creates a table.
export async function readiness() {
  const connection = await pool.getConnection();
  try {
    const status = await getMigrationStatus(connection, { create: false });
    return {
      ready: status.pending.length === 0,
      version,
      startedAt,
      uptimeSeconds: Math.round(process.uptime()),
      database: 'ok',
      migrations: { applied: status.applied.length, pending: status.pending },
    };
  } finally {
    connection.release();
  }
}
