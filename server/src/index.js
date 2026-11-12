import { env } from './config/env.js';
import { createApp } from './app.js';
import { pool } from './db/pool.js';
import { log } from './middleware/requestLog.js';

const app = createApp();

const server = app.listen(env.port, () => {
  log('info', 'server started', { port: env.port, env: env.nodeEnv, servesSite: Boolean(env.web.clientDistDir) });
});

// Graceful shutdown: stop accepting requests, then close the database pool.
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// A crash is logged, then the process exits so the service manager (systemd) restarts it in a clean state.
process.on('unhandledRejection', (reason) => {
  log('error', 'unhandled promise rejection', { error: reason instanceof Error ? reason.message : String(reason) });
  shutdown('unhandledRejection');
});
process.on('uncaughtException', (error) => {
  log('error', 'uncaught exception', { error: error.message });
  shutdown('uncaughtException');
});
