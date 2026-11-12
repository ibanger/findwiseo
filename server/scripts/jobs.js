// Scheduled jobs. Run from cron (see deploy/README in Phase 7):
//   npm run jobs -- alerts          check price alerts and queue emails (run after each import or feed sync)
//   npm run jobs -- notifications   send queued emails through MAIL_TRANSPORT
//   npm run jobs -- rates           fetch the ECB euro reference rates (once a day, after 16:00 CET)
//   npm run jobs -- all             alerts, then notifications, then rates
// Output is a one-line JSON summary per job; no email addresses, links or tokens are printed.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(argv) {
  const job = argv[2];
  const known = ['alerts', 'notifications', 'rates', 'all'];
  if (!known.includes(job)) {
    console.error(`Usage: npm run jobs -- <${known.join('|')}>`);
    return 2;
  }
  let failed = false;
  const step = async (name, fn) => {
    try {
      console.log(`${name}: ${JSON.stringify(await fn())}`);
    } catch (error) {
      failed = true;
      console.error(`${name} failed: ${error.message}`);
    }
  };
  if (job === 'alerts' || job === 'all') {
    const { checkPriceAlerts } = await import('../src/services/alertService.js');
    await step('alerts', () => checkPriceAlerts());
  }
  if (job === 'notifications' || job === 'all') {
    const { createTransport } = await import('../src/services/notifications/mailer.js');
    const { sendDueMessages } = await import('../src/services/notifications/outboxSender.js');
    await step('notifications', () => sendDueMessages({ transport: createTransport() }));
  }
  if (job === 'rates' || job === 'all') {
    const { fetchEcbDaily, storeRates } = await import('../src/services/rates/ecbRates.js');
    await step('rates', async () => {
      const daily = await fetchEcbDaily();
      return { date: daily.date, stored: await storeRates(daily) };
    });
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  run(process.argv).then(async (code) => {
    const { pool } = await import('../src/db/pool.js');
    await pool.end().catch(() => {});
    process.exit(code);
  });
}
