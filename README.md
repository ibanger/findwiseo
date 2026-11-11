# findwiseo

Shop smarter. Decide better.

A shopping intelligence website, launching in India (INR, English) with global-ready markets, built by BLACKORIGINX PRIVATE LIMITED. Product discovery and full-text search, comparison, verified price history, price-drop alerts, deals from Cuelinks, an AI shopping assistant grounded in catalogue data (Google Gemini), and accounts.

## Layout

```
client/   React 18 + Vite + React Router (16 pages, black-and-white design)
server/   Express REST API, MySQL 8 migrations, CSV catalogue importer
docs/     technical overview, migrations, catalogue import, Cuelinks, AI assistant, verification
```

## Quick start

Requirements: Node.js 20.12+ and MySQL 8.0+.

```bash
# 1. Database (as an admin user)
#    CREATE DATABASE findwiseo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

# 2. API
cd server
cp .env.example .env          # set DB_* and JWT_SECRET
npm install
npm run migrate:status
npm run migrate
npm test
npm run dev                   # http://localhost:4000

# 3. Web app (second terminal)
cd client
npm install
npm run dev                   # http://localhost:5173 (proxies /api to :4000)
```

Production build: `cd client && SITE_URL=https://your-confirmed-domain.example npm run build`, then serve `client/dist` and run `NODE_ENV=production npm start` in `server/`.

## Documentation

- [Technical overview](docs/TECHNICAL.md): architecture, API table, security summary
- [Migrations](docs/MIGRATIONS.md): safe execution, recovery, and what the runner does not protect against
- [Catalogue import](docs/CATALOGUE_IMPORT.md): CSV format and validation rules. Only authorised data.
- [Cuelinks](docs/CUELINKS.md): integration status and what is needed
- [AI assistant](docs/AI_ASSISTANT.md): grounded-answer design and provider contract
- [Verification](docs/VERIFICATION.md): what has been run and what you need to run
- [Accounts and notifications](docs/ACCOUNTS_AND_NOTIFICATIONS.md): verification, reset, alerts, email, markets, exchange-rate estimates
- [Deployment](docs/DEPLOYMENT.md): architecture, least-privilege database users, release and rollback
- [Operations](docs/OPERATIONS.md): health checks, logs, backups and restore drill
- [Security review](docs/SECURITY_REVIEW.md): audit findings, fixes and residual risks

## Status

**Verified locally; not deployed.** Unit, HTTP, MySQL integration, build, browser layout and accessibility checks pass (details in `docs/VERIFICATION.md`). Live Cuelinks and Gemini calls have **not** been run (no keys configured), and no real product feed is connected yet.

| Suite | Defined | Passed | Failed | Skipped |
|---|---|---|---|---|
| Server (unit + HTTP) | 158 | 158 | 0 | 0 |
| Client | 22 | 22 | 0 | 0 |
| MySQL integration (`npm run test:db`, MySQL 8.4, schema 001–007) | 47 | 47 | 0 | 0 |
| Browser: 21 pages × 3 widths, axe-core WCAG 2.1 A/AA | 63 | 63 | 0 | 0 |
| `npm audit` (server, client) | | 0 vulnerabilities | | |

CI (`.github/workflows/ci.yml`) runs all of the above on Node 22 and 24, plus the MySQL integration suite against a disposable MySQL 8.4 container. Check your environment with `cd server && npm run check:env`.

Full command sequence and expected output: `docs/VERIFICATION.md`.

## Not connected, by design

- **Cuelinks affiliate links:** implemented (`docs/CUELINKS.md`). Active once `CUELINKS_API_KEY` is set; until then clicks go to the plain retailer URL.
- **AI shopping assistant:** implemented with Google Gemini (`docs/AI_ASSISTANT.md`). Returns 501 until `GEMINI_API_KEY` is set. Answers only from database data.
- **Email:** implemented over SMTP (`docs/ACCOUNTS_AND_NOTIFICATIONS.md`). Needs an SMTP provider; until then messages stay queued.
- **Product data:** nothing is seeded. Load authorised data with the CSV importer or authorised feeds (`npm run sync:feeds`).

## Legal drafts

Privacy Policy, Terms and Conditions, and Affiliate Disclosure are drafts marked "pending legal review". Items in square brackets are placeholders for information not yet supplied, including the registered address and support email.

## Security

Passwords are bcrypt-hashed. Sessions use httpOnly, SameSite=Strict cookies. Forms and state-changing requests are protected against CSRF. Requests are rate-limited, all SQL is parameterised, and secrets come only from environment variables. `.env` files and `node_modules` are never committed.
