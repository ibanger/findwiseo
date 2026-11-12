// Read-only environment check. Run before migrating or starting the server:
//
//   npm run check:env
//
// It never prints a secret value: settings are reported only as "set" or "missing".
// It never writes to the database: the migration status uses the read-only mode of the runner.
// Exit code 0 when everything required is in place, 1 otherwise.

const results = [];
const report = (status, label, detail = '') => results.push({ status, label, detail });

// Settings that hold secrets are reported as set/missing only.
const SECRET_SETTINGS = ['DB_PASSWORD', 'JWT_SECRET', 'ADMIN_JWT_SECRET', 'CUELINKS_API_KEY', 'CUELINKS_WEBHOOK_SECRET', 'GEMINI_API_KEY', 'AI_API_KEY', 'SMTP_PASSWORD'];
const PLAIN_SETTINGS = ['NODE_ENV', 'PORT', 'CLIENT_ORIGIN', 'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_NAME', 'DEFAULT_CURRENCY', 'DEFAULT_COUNTRY', 'OFFER_MAX_AGE_HOURS', 'CUELINKS_CHANNEL_ID', 'APP_URL', 'MAIL_TRANSPORT', 'MAIL_FROM', 'CONTACT_INBOX', 'SMTP_HOST'];

async function main() {
  let env;
  try {
    ({ env } = await import('../src/config/env.js'));
    report('ok', 'Configuration loads', env.isProduction ? 'production rules applied' : `${env.nodeEnv} mode`);
  } catch (error) {
    // env.js error messages name settings, never their values.
    report('fail', 'Configuration loads', error.message);
    return finish();
  }

  for (const name of SECRET_SETTINGS) {
    report(process.env[name] ? 'ok' : 'info', name, process.env[name] ? 'set (value hidden)' : 'not set');
  }
  for (const name of PLAIN_SETTINGS) {
    report(process.env[name] ? 'ok' : 'info', name, process.env[name] ? 'set' : 'not set (default used)');
  }
  report('ok', 'Market', `${env.market.currency} / ${env.market.country}`);
  report(env.mail.transport === 'disabled' ? 'info' : 'ok', 'Email', `${env.mail.transport}${env.mail.transport === 'smtp' ? ` via ${env.mail.smtp.host || 'NO HOST'}` : ''}; links use ${env.appUrl}`);
  report('ok', 'Session lifetime', `${env.auth.sessionTtlSeconds} seconds`);
  report('ok', 'Offer freshness window', `${env.catalogue.offerMaxAgeHours} hours`);
  report(env.cuelinks.apiKey ? 'ok' : 'info', 'Cuelinks', env.cuelinks.apiKey
    ? `API key present; channel ${env.cuelinks.channelId ?? 'default'}; postbacks ${env.cuelinks.webhookSecret ? 'enabled' : 'disabled'} (run: npm run cuelinks -- ping)`
    : 'not configured (plain retailer links are used)');
  report(env.ai.apiKey ? 'ok' : 'info', 'AI assistant', env.ai.apiKey
    ? `Gemini key present; model ${env.ai.model}; daily limit ${env.ai.dailyRequestLimit}`
    : 'not configured (assistant returns 501)');

  const { pool } = await import('../src/db/pool.js');
  try {
    const [[server]] = await pool.query(
      `SELECT VERSION() AS version, @@session.time_zone AS tz, @@character_set_server AS cs,
              @@collation_server AS coll, DATABASE() AS db`,
    );
    const major = Number(String(server.version).split('.')[0]);
    report(major >= 8 ? 'ok' : 'fail', 'MySQL version', `${server.version}${major >= 8 ? '' : ' (8.0 or later required)'}`);
    report(server.db ? 'ok' : 'fail', 'Database selected', server.db || 'none');
    report(server.tz === '+00:00' || server.tz === 'UTC' ? 'ok' : 'fail', 'Session time zone', server.tz);
    report(server.cs === 'utf8mb4' ? 'ok' : 'warn', 'Server character set', `${server.cs} / ${server.coll}`);

    const [[dbCharset]] = await pool.query(
      'SELECT default_character_set_name AS cs FROM information_schema.schemata WHERE schema_name = DATABASE()',
    );
    report(dbCharset?.cs === 'utf8mb4' ? 'ok' : 'fail', 'Database character set', dbCharset?.cs || 'unknown');

    const { getMigrationStatus } = await import('../src/db/migrate.js');
    const connection = await pool.getConnection();
    try {
      const status = await getMigrationStatus(connection, { create: false });
      report('ok', 'Migrations applied', status.applied.join(', ') || 'none');
      report(status.pending.length ? 'info' : 'ok', 'Migrations pending', status.pending.join(', ') || 'none');
    } finally {
      connection.release();
    }
  } catch (error) {
    // mysql2 error messages contain the user and host, never the password.
    report('fail', 'Database connection', `${error.code || ''} ${error.message}`.trim());
  } finally {
    await pool.end().catch(() => {});
  }
  return finish();
}

function finish() {
  const width = Math.max(...results.map((r) => r.label.length));
  for (const r of results) {
    console.log(`${r.status.toUpperCase().padEnd(5)} ${r.label.padEnd(width)}  ${r.detail}`);
  }
  const failed = results.filter((r) => r.status === 'fail').length;
  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll required checks passed.');
  return failed ? 1 : 0;
}

main().then((code) => process.exit(code));
