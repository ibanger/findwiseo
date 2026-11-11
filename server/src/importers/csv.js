// Minimal RFC 4180 CSV parser: quoted fields, escaped quotes (""), CRLF or LF line endings, optional UTF-8 BOM.
// Returns an array of rows, each row an array of strings. Blank lines are dropped.
export function parseCsv(text) {
  const src = String(text).replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) throw new Error('CSV has an unterminated quoted field');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

// Turns parsed CSV into header-keyed records. `line` is the 1-based line in the file where the record starts,
// approximately: a quoted field containing a line break shifts later numbers.
export function csvToRecords(text) {
  const parsed = parseCsv(text);
  if (parsed.length === 0) return { headers: [], records: [] };
  const [headerRow, ...bodyRows] = parsed;
  const headers = headerRow.map((h) => h.trim().toLowerCase());
  const records = bodyRows.map((cells, index) => ({
    line: index + 2,
    values: Object.fromEntries(headers.map((h, i) => [h, (cells[i] ?? '').trim()])),
  }));
  return { headers, records };
}
