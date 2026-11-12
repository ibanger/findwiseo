#!/usr/bin/env bash
# Restores a backup made by backup-mysql.sh into a database.
#
# Safety:
# - The checksum is verified first.
# - The target database must already exist, and if it has tables you must pass --yes: restoring replaces them.
# - Practise on a separate database (for example findwiseo_restore_check) before touching production.
#
# Usage: restore-mysql.sh <backup.sql.gz> <target_database> [--yes]
set -euo pipefail

FILE="${1:?backup file required}"
TARGET="${2:?target database required}"
CONFIRM="${3:-}"
OPTIONS_FILE="${MYSQL_OPTIONS_FILE:-/srv/findwiseo/shared/restore.my.cnf}"
MYSQL="${MYSQL:-mysql}"

[ -r "$OPTIONS_FILE" ] || { echo "restore: option file $OPTIONS_FILE not readable" >&2; exit 1; }
if [ -f "$FILE.sha256" ]; then
  (cd "$(dirname "$FILE")" && (sha256sum -c "$(basename "$FILE").sha256" 2>/dev/null || shasum -a 256 -c "$(basename "$FILE").sha256")) >/dev/null \
    || { echo "restore: checksum mismatch for $FILE" >&2; exit 1; }
fi
gzip -t "$FILE"

TABLES=$("$MYSQL" --defaults-extra-file="$OPTIONS_FILE" -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$TARGET'")
if [ "$TABLES" != "0" ] && [ "$CONFIRM" != "--yes" ]; then
  echo "restore: $TARGET has $TABLES tables. Re-run with --yes to replace them." >&2
  exit 1
fi

gzip -cd "$FILE" | "$MYSQL" --defaults-extra-file="$OPTIONS_FILE" --default-character-set=utf8mb4 "$TARGET"
echo "restore: $FILE restored into $TARGET"
"$MYSQL" --defaults-extra-file="$OPTIONS_FILE" -t -e "SELECT filename, applied_at FROM \`$TARGET\`.schema_migrations ORDER BY filename"
