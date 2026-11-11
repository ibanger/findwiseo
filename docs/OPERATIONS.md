# Operations: monitoring, logs, backups and recovery

## Health checks

| Endpoint | Meaning | Use |
|---|---|---|
| `GET /api/health` | The process answers and MySQL responds | Uptime monitor every 1 to 5 minutes. A free tier of UptimeRobot, Better Stack or Healthchecks.io is enough. |
| `GET /api/health/ready` | Also: every migration file is applied. 503 with the pending list otherwise. Includes version and uptime. | Deploy scripts and load balancers |

## Logs

- The application writes one JSON object per line to stdout and stderr, captured by systemd: `journalctl -u findwiseo -f`, or `journalctl -u findwiseo -p err` for errors only.
- Request lines contain time, request id, method, the path **without its query string**, status and duration. Bodies, cookies, headers and query strings are never logged.
- Every response has an `X-Request-Id` header. Ask users for it when they report a problem, then search the logs for it.
- Unhandled errors are logged with the request id, and the client gets a generic message. An unhandled crash is logged, and systemd restarts the service.
- Caddy writes JSON access logs to `/var/log/caddy/findwiseo-access.log`, rotated at 50 MB with 10 files kept.
- Jobs (`npm run jobs`, `sync:feeds`, `cuelinks`) print one-line summaries with no addresses, links or tokens. Cron mails or logs them.

Optional: ship journald to a log service, such as the Grafana Cloud free tier, and alert on `level=error`.

## Backups

- `deploy/backup/backup-mysql.sh`, nightly at 02:30 (from cron):
  - a consistent `mysqldump --single-transaction`, gzip-compressed
  - a SHA-256 checksum
  - an incomplete dump is never kept
  - 14 days of local copies
  - credentials come from a mode-600 option file, never the command line
- **Off-server copy (required):** a backup on the same disk does not protect against losing the server. Copy `/srv/findwiseo/shared/backups` daily to separate storage. For example, rclone to an object-storage free tier or to a second machine, encrypted at rest.

## Restore drill (do monthly, and before launch)

```bash
mysql -e "CREATE DATABASE findwiseo_restore_check CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
deploy/backup/restore-mysql.sh /srv/findwiseo/shared/backups/<latest>.sql.gz findwiseo_restore_check
# Compare row counts with production, then:
mysql -e "DROP DATABASE findwiseo_restore_check"
```

This drill was run during development (2026-11-11), from `findwiseo_test` into `findwiseo_restore_check` on a throwaway MySQL 8.4.13:
- all 20 tables restored with identical row counts
- the migration history came back intact
- restoring over existing tables was refused without `--yes`

## Recovery targets (proposed)

- **Recovery point objective:** 24 hours (nightly backup). Add MySQL binary logs if you need less.
- **Recovery time objective:** about 1 hour: provision, restore, deploy the last release tag.

## Routine checks

- Daily:
  - feeds sync without `rejected` runs (`SELECT * FROM import_runs ORDER BY id DESC LIMIT 20`)
  - outbox has no growing `failed` count
  - assistant failures (`SELECT * FROM assistant_usage ORDER BY usage_date DESC LIMIT 7`)
- Weekly: review Dependabot pull requests; CI runs `npm audit` on every push.
- Monthly: restore drill; rotate any credential that may have been exposed.
