# Deployment

**Nothing has been deployed.** This is the prepared configuration and procedure. Each step that touches a server, a domain or a paid service needs the founder's approval.

## Target architecture (zero-cost option)

```
Internet ──HTTPS──▶ Caddy (TLS via Let's Encrypt, HSTS, gzip)
                        │
                        ▼ http://127.0.0.1:4000
                    Node 22 LTS (systemd: findwiseo.service)
                        ├── /api/*      Express API
                        └── everything else: client/dist with server-rendered product metadata, sitemap.xml, robots.txt
                        │
                        ▼ 127.0.0.1:3306
                    MySQL 8.4 (bound to localhost only)
cron: feeds, alerts, emails, ECB rates, Cuelinks sync, nightly backup
```

One origin serves both the site and `/api`, because the session cookie is `SameSite=Strict`.

A single small VM is enough at launch. An Oracle Cloud "Always Free" Ampere VM is one zero-cost option; check its current terms before relying on it. **A domain name is the one unavoidable cost** (about $10 a year).

## 1. Server preparation (once)

```bash
# As root on Ubuntu 24.04 LTS
apt update && apt upgrade -y
apt install -y mysql-server-8.4 caddy git            # or MySQL from the official APT repo if 8.4 is not packaged
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt install -y nodejs
adduser --system --group --home /srv/findwiseo findwiseo
mkdir -p /srv/findwiseo/{releases,shared/backups} && chown -R findwiseo:findwiseo /srv/findwiseo
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable   # MySQL (3306) is NOT opened
```

MySQL: keep `bind-address = 127.0.0.1` and `mysqlx = OFF`, set `default-time-zone = '+00:00'` and utf8mb4 (the same settings as the local development server), and run `mysql_secure_installation`.

## 2. Database and least-privilege users (once)

Run as MySQL root. Generate every password with `openssl rand -base64 32` and keep them only in the option and env files below.

```sql
CREATE DATABASE findwiseo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- Runtime: data only, cannot change the schema.
CREATE USER 'findwiseo_app'@'localhost' IDENTIFIED BY '<app password>';
GRANT SELECT, INSERT, UPDATE, DELETE ON findwiseo.* TO 'findwiseo_app'@'localhost';
-- Migrations: schema changes, used only during a release.
CREATE USER 'findwiseo_migrate'@'localhost' IDENTIFIED BY '<migrate password>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES ON findwiseo.* TO 'findwiseo_migrate'@'localhost';
-- Backups: read-only.
CREATE USER 'findwiseo_backup'@'localhost' IDENTIFIED BY '<backup password>';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES, EVENT ON findwiseo.* TO 'findwiseo_backup'@'localhost';
GRANT PROCESS ON *.* TO 'findwiseo_backup'@'localhost';
```

The migration runner also needs `GET_LOCK`, which every user has. `DROP` is granted to the migration user only because future migrations might need it. **All seven current migrations are additive.**

## 3. Configuration (once)

- `/srv/findwiseo/shared/server.env` (mode 600): start from `server/production.env.example`. The server refuses to start in production, listing every problem, if `JWT_SECRET`, `DB_PASSWORD`, an https `APP_URL` and `CLIENT_ORIGIN`, Secure cookies, or SMTP settings are missing or unsafe.
- `/srv/findwiseo/shared/backup.my.cnf` and `restore.my.cnf` (mode 600): `[client]` with the backup user, or root for restore.
- `/etc/caddy/Caddyfile`: from `deploy/caddy/Caddyfile` with your domain. nginx plus certbot is the alternative in `deploy/nginx/`.
- `/etc/systemd/system/findwiseo.service`: from `deploy/systemd/`.
- `/etc/cron.d/findwiseo`: from `deploy/cron/findwiseo.cron`.

## 4. Release procedure

```bash
# As findwiseo
REL=/srv/findwiseo/releases/$(date -u +%Y%m%d%H%M%S)
git clone --depth 1 --branch <release-tag> https://github.com/ibanger/findwiseo.git "$REL"
cd "$REL/server" && npm ci --omit=dev --ignore-scripts
cd "$REL/client" && npm ci --ignore-scripts && SITE_URL=https://<domain> npm run build
cd "$REL/server" && set -a && . /srv/findwiseo/shared/server.env && set +a

npm run check:env                                       # read-only: settings, DB version, time zone, charset
/srv/findwiseo/current/deploy/backup/backup-mysql.sh    # backup BEFORE any migration
npm run migrate:status                                  # read-only: shows pending migrations
# Review the SQL of every pending migration, get approval, then (with DB_USER/DB_PASSWORD of findwiseo_migrate):
DB_USER=findwiseo_migrate DB_PASSWORD=... npm run migrate

ln -sfn "$REL" /srv/findwiseo/current
sudo systemctl restart findwiseo
curl -fsS https://<domain>/api/health/ready             # 200, "pending": []
```

## 5. Rollback plan

| Situation | Action |
|---|---|
| New code misbehaves, no migration in the release | `ln -sfn /srv/findwiseo/releases/<previous> /srv/findwiseo/current && sudo systemctl restart findwiseo`. Takes seconds. |
| New code misbehaves, release included additive migrations (all current ones are) | Same as above. Earlier code ignores the added columns, tables and indexes, so the schema can stay. |
| A migration failed part-way | MySQL DDL commits each statement, so earlier statements may stay applied. Stop the service, restore the backup taken just before (`deploy/backup/restore-mysql.sh <file> findwiseo --yes`), and switch back to the previous release. |
| Data damaged by a bug | Restore the latest nightly backup into `findwiseo_restore_check`, compare, then restore into `findwiseo` during a maintenance window. |

Keep the last 3 releases in `/srv/findwiseo/releases`. Tag every release in Git (`vYYYY.MM.DD-N`).

## 6. Release checklist

- [ ] CI green on the release commit: unit tests on Node 22 and 24, client build, MySQL 8.4 integration suite, `npm audit` with no high or critical findings
- [ ] Pending migrations reviewed and approved; backup taken
- [ ] `npm run check:env` passes on the server
- [ ] `/api/health/ready` returns 200 after the restart
- [ ] Smoke test: home, search, a product page, register and email confirmation, password reset, a price alert, an outbound offer click
- [ ] Legal pages reviewed by counsel, and every `[placeholder]` replaced
- [ ] Uptime monitor and backup copy (docs/OPERATIONS.md) confirmed working
