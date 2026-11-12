#!/usr/bin/env bash
# Nightly logical backup of the findwiseo database.
#
# Credentials come from a MySQL option file (mode 600), never from the command line, so they never appear in the
# process list or logs. Create it once:
#   [client]
#   user=findwiseo_backup
#   password=...            (a user with SELECT, SHOW VIEW, TRIGGER, LOCK TABLES, PROCESS, EVENT on findwiseo.*)
#   host=127.0.0.1
#
# --single-transaction gives a consistent InnoDB snapshot without locking the site.
# Usage: backup-mysql.sh [database] [backup_dir] [days_to_keep]
set -euo pipefail

DB="${1:-${DB_NAME:-findwiseo}}"
DIR="${2:-/srv/findwiseo/shared/backups}"
KEEP_DAYS="${3:-14}"
OPTIONS_FILE="${MYSQL_OPTIONS_FILE:-/srv/findwiseo/shared/backup.my.cnf}"
MYSQLDUMP="${MYSQLDUMP:-mysqldump}"

[ -r "$OPTIONS_FILE" ] || { echo "backup: option file $OPTIONS_FILE not readable" >&2; exit 1; }
mkdir -p "$DIR"
chmod 700 "$DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$DIR/${DB}-${STAMP}.sql.gz"
TMP="$OUT.partial"

"$MYSQLDUMP" --defaults-extra-file="$OPTIONS_FILE" \
  --single-transaction --quick --routines --triggers --events \
  --set-gtid-purged=OFF --no-tablespaces --default-character-set=utf8mb4 \
  "$DB" | gzip -9 > "$TMP"

# A dump that did not finish has no completion line; never keep it as a backup.
gzip -cd "$TMP" | tail -n 1 | grep -q 'Dump completed' || { rm -f "$TMP"; echo "backup: dump incomplete" >&2; exit 1; }
mv "$TMP" "$OUT"
chmod 600 "$OUT"
sha256sum "$OUT" > "$OUT.sha256" 2>/dev/null || shasum -a 256 "$OUT" > "$OUT.sha256"

# Keep the last KEEP_DAYS days locally. Copy backups off this server too (see docs/OPERATIONS.md).
find "$DIR" -name "${DB}-*.sql.gz*" -mtime "+$KEEP_DAYS" -delete
echo "backup: wrote $OUT ($(du -h "$OUT" | cut -f1))"
