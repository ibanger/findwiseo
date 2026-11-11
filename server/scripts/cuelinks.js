// Cuelinks operations. Needs CUELINKS_API_KEY in server/.env (never printed).
//
// Usage (from server/):
//   npm run cuelinks -- ping                          check the key: account currency and key scopes
//   npm run cuelinks -- sync-campaigns                campaigns (merchant programmes) for the market country
//   npm run cuelinks -- sync-offers                   coupons and deals into the Deals page (run sync-campaigns first)
//   npm run cuelinks -- sync-transactions             new and updated transactions since the last sync
//   npm run cuelinks -- sync-transactions --since 2026-10-01   backfill from a date
//   npm run cuelinks -- sync-all                      campaigns, offers, then transactions
//   npm run cuelinks -- report [--days 30]            clicks and transactions from the local database
//
// Schedule sync-all with cron (for example hourly). Postbacks give near real-time updates in between.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(argv, { client: injectedClient } = {}) {
  const [command, ...rest] = argv.slice(2);
  const flag = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : null);
  const { env } = await import('../src/config/env.js');
  const sync = await import('../src/services/affiliate/cuelinksSync.js');

  if (command === 'report') {
    const days = Number(flag('--days') || 30);
    console.log(JSON.stringify(await sync.affiliateReport({ days }), null, 2));
    return 0;
  }

  const known = ['ping', 'sync-campaigns', 'sync-offers', 'sync-transactions', 'sync-all'];
  if (!known.includes(command)) {
    console.error(`Usage: npm run cuelinks -- <${[...known, 'report'].join('|')}>`);
    return 2;
  }
  if (!env.cuelinks.apiKey && !injectedClient) {
    console.error('CUELINKS_API_KEY is not set in server/.env. Nothing was called.');
    return 2;
  }
  const { createCuelinksClient } = await import('../src/services/retailerIntegrations/cuelinksClient.js');
  const client = injectedClient || createCuelinksClient({ apiKey: env.cuelinks.apiKey, timeoutMs: 30_000 });

  if (command === 'ping') {
    const result = await client.ping();
    // The ping response also contains the account email; it is not printed.
    console.log(`status: ${result.status}, API version: ${result.version}`);
    console.log(`publisher: ${result.publisher?.name ?? 'unknown'} (reporting currency ${result.publisher?.currency ?? 'unknown'})`);
    const scopes = result.api_key?.scopes;
    console.log(`key scopes: ${scopes === null || scopes === undefined ? 'legacy key (full access)' : scopes.join(', ') || 'none'}`);
    const needed = ['write:links', 'read:campaigns', 'read:offers', 'read:transactions'];
    if (Array.isArray(scopes)) {
      const missing = needed.filter((s) => !scopes.includes(s));
      if (missing.length) console.log(`missing scopes for FINDWISEO: ${missing.join(', ')}`);
    }
    return 0;
  }
  if (command === 'sync-campaigns' || command === 'sync-all') {
    console.log('campaigns:', JSON.stringify(await sync.syncCampaigns({ client })));
  }
  if (command === 'sync-offers' || command === 'sync-all') {
    console.log('offers:', JSON.stringify(await sync.syncOffers({ client })));
  }
  if (command === 'sync-transactions' || command === 'sync-all') {
    console.log('transactions:', JSON.stringify(await sync.syncTransactions({ client, since: flag('--since') })));
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  run(process.argv)
    .then(async (code) => {
      const { pool } = await import('../src/db/pool.js');
      await pool.end().catch(() => {});
      process.exit(code);
    })
    .catch(async (error) => {
      console.error(error.message);
      const { pool } = await import('../src/db/pool.js');
      await pool.end().catch(() => {});
      process.exit(1);
    });
}
