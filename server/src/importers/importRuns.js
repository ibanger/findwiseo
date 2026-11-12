import { query } from '../db/pool.js';

// Records each committed import or feed sync in import_runs (migration 002), so every stored price can be traced
// to the run, file or feed that wrote it. Dry runs write nothing, including here.
// source_name is a file or feed name, never a URL: feed URLs can carry access tokens.

export async function startImportRun({ sourceType, sourceName, rowsRead = 0 }, run = query) {
  const result = await run(
    "INSERT INTO import_runs (source_type, source_name, status, rows_read) VALUES (?, ?, 'running', ?)",
    [sourceType, String(sourceName).slice(0, 255), rowsRead],
  );
  return Number(result.insertId);
}

export async function finishImportRun(id, { status, rowsWritten = 0, rowsSkipped = 0, errorCount = 0, counts = null, message = null }, run = query) {
  await run(
    `UPDATE import_runs
     SET status = ?, rows_written = ?, rows_skipped = ?, error_count = ?, counts = ?, message = ?, finished_at = NOW()
     WHERE id = ?`,
    [status, rowsWritten, rowsSkipped, errorCount, counts ? JSON.stringify(counts) : null, message ? String(message).slice(0, 1000) : null, id],
  );
}
