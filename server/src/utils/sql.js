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
