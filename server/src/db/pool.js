import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

// One shared pool for the process.
// Every query uses ? placeholders. mysql2 escapes the values before they reach MySQL, so user input is never concatenated into SQL.
// pool.query is used instead of pool.execute because prepared statements reject some placeholder positions (for example LIMIT ?) on some MySQL builds.
export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  connectionLimit: env.db.connectionLimit,
  waitForConnections: true,
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: 'Z',
});

// mysql2 reads dates as UTC (timezone 'Z'). Pin every session to UTC as well, so NOW() and TIMESTAMP
// conversions agree with it even on a server whose global time zone is not UTC.
// The statement is queued on the new connection, so it runs before any query the application sends.
pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work({
      query: async (sql, params = []) => {
        const [rows] = await connection.query(sql, params);
        return rows;
      },
    });
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function checkDatabase() {
  await pool.query('SELECT 1');
  return true;
}
