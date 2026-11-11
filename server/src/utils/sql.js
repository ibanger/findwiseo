// Escapes the LIKE wildcards % and _ (and the escape character itself) so user input matches literally.
// MySQL's default LIKE escape character is the backslash.
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

// Splits a migration file into single statements.
// Limitation: splits on ";" followed by a newline, so it must not be used for SQL containing semicolons inside string literals.
export function splitSqlStatements(sql) {
  const withoutComments = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(/;\s*\n/)
    .map((statement) => statement.trim().replace(/;\s*$/, '').trim())
    .filter((statement) => statement.length > 0);
}
