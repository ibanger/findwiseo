// Imports an authorised catalogue CSV. Dry run by default: nothing is written unless --commit is given.
//
// Usage:
//   node scripts/import-catalogue.js path/to/catalogue.csv            validate only
//   node scripts/import-catalogue.js path/to/catalogue.csv --commit   validate, then write
//
// The file must come from a source you are authorised to use (a retailer feed, an affiliate network report,
// or data you have permission to publish). Do not use scraped retailer data.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db/pool.js';
import { csvToRecords } from '../src/importers/csv.js';
import { validateCatalogueRecords } from '../src/importers/catalogueRules.js';
import { writeCatalogueRows } from '../src/importers/catalogueImport.js';
import { startImportRun, finishImportRun } from '../src/importers/importRuns.js';
import { findTestFixtureRows, TEST_FIXTURE_PREFIX } from '../src/importers/catalogueRules.js';
import { env } from '../src/config/env.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ERRORS_SHOWN = 50;

export async function run(argv) {
  const args = argv.slice(2);
  const commit = args.includes('--commit');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) {
    console.error('Usage: node scripts/import-catalogue.js <file.csv> [--commit]');
    return 2;
  }

  const absolute = path.resolve(file);
  const stat = await fs.stat(absolute);
  if (stat.size > MAX_FILE_BYTES) {
    console.error(`File is ${stat.size} bytes. Limit is ${MAX_FILE_BYTES}.`);
    return 2;
  }

  const text = await fs.readFile(absolute, 'utf8');
  const parsed = csvToRecords(text);
  const { rows, errors, warnings } = validateCatalogueRecords(parsed);
  const sourceFile = path.basename(absolute);

  warnings.forEach((w) => console.warn(`warning  line ${w.line} ${w.field}: ${w.message}`));

  if (errors.length) {
    console.error(`Validation failed with ${errors.length} error(s). Nothing was written.`);
    errors.slice(0, MAX_ERRORS_SHOWN).forEach((e) => console.error(`error    line ${e.line} ${e.field}: ${e.message}`));
    if (errors.length > MAX_ERRORS_SHOWN) console.error(`...and ${errors.length - MAX_ERRORS_SHOWN} more.`);
    return 1;
  }

  // Test-only fixtures are refused in production, and refused elsewhere unless the test database and opt-in are both present.
  const fixtures = findTestFixtureRows(rows);
  if (fixtures.length) {
    if (env.isProduction) {
      console.error(`Refusing: ${fixtures.length} test-only row(s) (slug prefix "${TEST_FIXTURE_PREFIX}") in a production environment.`);
      return 1;
    }
    if (process.env.FINDWISEO_ALLOW_TEST_FIXTURES !== '1' || !/_test$/.test(env.db.database)) {
      console.error(`Refusing: ${fixtures.length} test-only row(s) (slug prefix "${TEST_FIXTURE_PREFIX}"). They are allowed only when FINDWISEO_ALLOW_TEST_FIXTURES=1 and DB_NAME ends in _test.`);
      return 1;
    }
  }

  const products = new Set(rows.map((r) => r.productSlug)).size;
  const retailers = new Set(rows.map((r) => r.retailerSlug)).size;
  console.log(`Valid: ${rows.length} offer row(s), ${products} product(s), ${retailers} retailer(s) from ${sourceFile}.`);

  if (!commit) {
    console.log('Dry run. Re-run with --commit to write these rows to the database.');
    return 0;
  }

  const runId = await startImportRun({ sourceType: 'csv-file', sourceName: sourceFile, rowsRead: parsed.records.length });
  try {
    const counts = await writeCatalogueRows(rows, { sourceFile });
    await finishImportRun(runId, { status: 'succeeded', rowsWritten: rows.length, counts });
    console.log(`Committed (import run ${runId}):`, JSON.stringify(counts));
    return 0;
  } catch (error) {
    // The write is one transaction, so nothing from this file was stored. Record why.
    await finishImportRun(runId, { status: 'failed', errorCount: 1, message: error.message }).catch(() => {});
    throw error;
  }
}

// Only run when executed directly, so tests can import run() without side effects.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  run(process.argv)
    .then((code) => pool.end().then(() => process.exit(code)))
    .catch((error) => {
      console.error(error.message);
      pool.end().finally(() => process.exit(1));
    });
}
