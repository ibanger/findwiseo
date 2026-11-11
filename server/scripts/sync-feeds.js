// Syncs authorised product feeds into the catalogue. Dry run by default: nothing is written without --commit.
//
// Usage (from server/):
//   npm run sync:feeds                         validate every enabled feed, write nothing
//   npm run sync:feeds -- --feed <name>        one feed only
//   npm run sync:feeds -- --commit             validate, then write valid feeds
//   npm run sync:feeds -- --config <file>      use another configuration file (default: feeds.config.json)
//
// Schedule it with cron (for example every 6 hours) so prices stay within OFFER_MAX_AGE_HOURS.
// Feed URLs are never printed: only the feed name and host.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_ERRORS_SHOWN = 20;

export async function run(argv, { fetchImpl } = {}) {
  const args = argv.slice(2);
  const commit = args.includes('--commit');
  const only = args.includes('--feed') ? args[args.indexOf('--feed') + 1] : null;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const configFile = args.includes('--config')
    ? path.resolve(args[args.indexOf('--config') + 1])
    : path.resolve(here, '../feeds.config.json');

  const { loadFeedConfig, prepareFeed } = await import('../src/feeds/feedConfig.js');
  const { syncFeed } = await import('../src/feeds/syncFeed.js');

  let config;
  try {
    config = loadFeedConfig(configFile);
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  const feeds = config.feeds.filter((f) => !only || f.name === only);
  if (only && !feeds.length) {
    console.error(`No feed named "${only}" in ${path.basename(configFile)}.`);
    return 2;
  }

  let failures = 0;
  for (const feed of feeds) {
    const prepared = prepareFeed(feed);
    if (!prepared.ready) {
      console.log(`skip     ${feed.name}: ${prepared.reason}`);
      continue;
    }
    try {
      const summary = await syncFeed(feed, prepared, { commit, fetchImpl, environment: process.env });
      const head = `${summary.status.padEnd(8)} ${feed.name} (${prepared.host}): ${summary.rowsRead} read, ${summary.rowsValid} valid, ${summary.rowsSkipped} skipped`;
      console.log(summary.runId ? `${head}, import run ${summary.runId}` : head);
      summary.warnings.forEach((w) => console.log(`  warning line ${w.line} ${w.field}: ${w.message}`));
      summary.errors.slice(0, MAX_ERRORS_SHOWN).forEach((e) => console.log(`  error   line ${e.line} ${e.field}: ${e.message}`));
      if (summary.errors.length > MAX_ERRORS_SHOWN) console.log(`  ...and ${summary.errors.length - MAX_ERRORS_SHOWN} more`);
      if (summary.counts) console.log(`  written: ${JSON.stringify(summary.counts)}`);
      if (summary.status !== 'ok') failures += 1;
    } catch (error) {
      failures += 1;
      // Error messages from fetch name the problem, not the URL.
      console.log(`failed   ${feed.name} (${prepared.host}): ${error.message}`);
    }
  }
  if (!commit) console.log('\nDry run. Re-run with --commit to write valid feeds.');
  return failures ? 1 : 0;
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
