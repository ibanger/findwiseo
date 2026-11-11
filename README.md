# findwiseo

Shop smarter. Decide better.

A shopping intelligence website for India (INR, English), built by BLACKORIGINX PRIVATE LIMITED. Product discovery, search, comparison, deals, price tracking, wishlist and accounts.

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

## Status

**Verified locally, with exceptions.** Unit, HTTP, MySQL integration, build and end-to-end API checks pass (details in `docs/VERIFICATION.md`). Live Cuelinks calls and a browser walk-through have **not** been run yet.

| Suite | Defined | Passed | Failed | Skipped |
|---|---|---|---|---|
| Server (unit + HTTP) | 125 | 125 | 0 | 0 |
| Client | 17 | 17 | 0 | 0 |
| MySQL integration (`npm run test:db`, MySQL 8.4) | 28 | 28 | 0 | 0 |
| Client production build | | exit 0 | | |

CI (`.github/workflows/ci.yml`) runs all of the above on Node 22 and 24, plus the MySQL integration suite against a disposable MySQL 8.4 container. Check your environment with `cd server && npm run check:env`.

Full command sequence and expected output: `docs/VERIFICATION.md`.

## Not connected, by design

- **Cuelinks affiliate links:** implemented (`docs/CUELINKS.md`). Active once `CUELINKS_API_KEY` is set; until then clicks go to the plain retailer URL.
- **AI shopping assistant:** the endpoint returns 501 until a provider is registered. It answers only from database data.
- **Email:** messages are queued, not sent.
- **Product data:** nothing is seeded. Load authorised data with the CSV importer or authorised feeds (`npm run sync:feeds`).

## Legal drafts

Privacy Policy, Terms and Conditions, and Affiliate Disclosure are drafts marked "pending legal review". Items in square brackets are placeholders for information not yet supplied, including the registered address and support email.

## Security

Passwords are bcrypt-hashed. Sessions use httpOnly, SameSite=Strict cookies. Forms and state-changing requests are protected against CSRF. Requests are rate-limited, all SQL is parameterised, and secrets come only from environment variables. `.env` files and `node_modules` are never committed.
