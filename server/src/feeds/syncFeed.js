// Runs one authorised feed: download, map, validate with the catalogue rules, then (only with commit) write it in one
// transaction and record the run in import_runs. A dry run makes no database writes at all.
import { validateCatalogueRecords, findTestFixtureRows, TEST_FIXTURE_PREFIX } from '../importers/catalogueRules.js';
import { writeCatalogueRows } from '../importers/catalogueImport.js';
import { startImportRun, finishImportRun } from '../importers/importRuns.js';
import { downloadFeed, parseFeedText } from './csvFeed.js';

// Validates mapped records. In skip-rows mode, rows with errors are dropped and the rest is validated again, so
// cross-row rules (duplicate offers, conflicting product attributes) still hold for what is kept.
export function validateFeedRecords(mapped, feed) {
  const first = validateCatalogueRecords({ headers: mapped.headers, records: mapped.records });
  if (!first.errors.length || feed.onInvalidRows !== 'skip-rows') {
    return { rows: first.rows, errors: first.errors, warnings: first.warnings, skipped: 0 };
  }
  const badLines = new Set(first.errors.filter((e) => e.line > 1).map((e) => e.line));
  if (first.errors.some((e) => e.line === 1)) {
    return { rows: [], errors: first.errors, warnings: first.warnings, skipped: 0 }; // header problems cannot be skipped
  }
  const kept = mapped.records.filter((r) => !badLines.has(r.line));
  const second = validateCatalogueRecords({ headers: mapped.headers, records: kept });
  return {
    rows: second.rows,
    errors: second.errors,
    warnings: [...first.warnings, ...second.warnings],
    skipped: mapped.records.length - kept.length,
    skippedErrors: first.errors,
  };
}

export async function syncFeed(feed, prepared, { commit = false, fetchImpl, environment = {} } = {}) {
  const summary = { feed: feed.name, host: prepared.host, commit, status: 'ok', rowsRead: 0, rowsValid: 0, rowsSkipped: 0, errors: [], warnings: [] };

  const text = await downloadFeed({ url: prepared.url, maxBytes: feed.maxBytes, timeoutMs: feed.timeoutMs }, fetchImpl);
  const mapped = parseFeedText(text, feed);
  summary.rowsRead = mapped.records.length;

  if (mapped.problems.length) {
    summary.status = 'rejected';
    summary.errors = mapped.problems.map((message) => ({ line: 1, field: 'header', message }));
  } else if (mapped.records.length > feed.maxRows) {
    summary.status = 'rejected';
    summary.errors = [{ line: 0, field: 'file', message: `Feed has ${mapped.records.length} rows; the limit is ${feed.maxRows}` }];
  } else {
    const result = validateFeedRecords(mapped, feed);
    summary.warnings = result.warnings;
    summary.rowsSkipped = result.skipped;
    if (result.errors.length) {
      summary.status = 'rejected';
      summary.errors = result.errors;
    } else {
      summary.rowsValid = result.rows.length;
      summary.skippedErrors = result.skippedErrors || [];
      summary.rows = result.rows;
      if (!result.rows.length) {
        summary.status = 'rejected';
        summary.errors = [{ line: 0, field: 'file', message: 'No valid rows' }];
      }
    }
  }

  // Test fixtures must never reach a real catalogue, whatever their route in.
  if (summary.rows) {
    const fixtures = findTestFixtureRows(summary.rows);
    const testDbAllowed = environment.FINDWISEO_ALLOW_TEST_FIXTURES === '1' && /_test$/.test(environment.DB_NAME || '') && environment.NODE_ENV !== 'production';
    if (fixtures.length && !testDbAllowed) {
      summary.status = 'rejected';
      summary.errors = [{ line: 0, field: 'file', message: `${fixtures.length} test-only row(s) (slug prefix "${TEST_FIXTURE_PREFIX}") are not allowed here` }];
      delete summary.rows;
    }
  }

  if (!commit) return summary;

  if (summary.status !== 'ok') {
    // Record the rejection so a failing feed is visible, but write no catalogue rows.
    const runId = await startImportRun({ sourceType: 'feed', sourceName: feed.name, rowsRead: summary.rowsRead });
    await finishImportRun(runId, {
      status: 'rejected',
      errorCount: summary.errors.length,
      message: summary.errors.slice(0, 5).map((e) => `line ${e.line} ${e.field}: ${e.message}`).join(' | '),
    });
    summary.runId = runId;
    return summary;
  }

  const runId = await startImportRun({ sourceType: 'feed', sourceName: feed.name, rowsRead: summary.rowsRead });
  summary.runId = runId;
  try {
    // source_ref on each offer becomes "feed:<name>#run<id>:<line>", tracing every price to this run and feed line.
    const counts = await writeCatalogueRows(summary.rows, { sourceFile: `feed:${feed.name}#run${runId}` });
    await finishImportRun(runId, {
      status: 'succeeded',
      rowsWritten: summary.rows.length,
      rowsSkipped: summary.rowsSkipped,
      errorCount: (summary.skippedErrors || []).length,
      counts,
    });
    summary.counts = counts;
  } catch (error) {
    await finishImportRun(runId, { status: 'failed', errorCount: 1, message: error.message }).catch(() => {});
    summary.status = 'failed';
    summary.errors = [{ line: 0, field: 'write', message: error.message }];
  }
  return summary;
}
