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

**Not yet verified end to end.** The build environment cannot reach the npm registry (the session's egress policy returns 403 for it), and it has no MySQL server or browser. So the following have **not** been run: `npm install`, the Vite production build, the database migration, the CSV write path, the six HTTP tests, and browser checks.

What has been executed, with exact results (see `docs/VERIFICATION.md` for commands):

| Suite | Defined | Passed | Failed | Skipped |
|---|---|---|---|---|
| Server (unit + HTTP) | 80 | 74 | 0 | 6 |
| Client | 6 | 6 | 0 | 0 |

The server figures were obtained with zod linked temporarily from a preinstalled copy, because `npm install` could not run. Without that link, the schema test file fails to load because zod is missing (59 pass, 1 file fails to load, 6 skipped). The 6 skipped tests need Express and the other server packages. The MySQL integration suite (`npm run test:db`) has not been run. Re-run everything after `npm install` to confirm.

Full command sequence and expected output: `docs/VERIFICATION.md`.

## Not connected, by design

- **Cuelinks affiliate links:** the adapter seam exists. Clicks go to the plain retailer URL.
- **AI shopping assistant:** the endpoint returns 501 until a provider is registered. It answers only from database data.
- **Email:** messages are queued, not sent.
- **Product data:** nothing is seeded. Load authorised data with the CSV importer.

## Legal drafts

Privacy Policy, Terms and Conditions, and Affiliate Disclosure are drafts marked "pending legal review". Items in square brackets are placeholders for information not yet supplied, including the registered address and support email.

## Security

Passwords are bcrypt-hashed. Sessions use httpOnly, SameSite=Strict cookies. Forms and state-changing requests are protected against CSRF. Requests are rate-limited, all SQL is parameterised, and secrets come only from environment variables. `.env` files and `node_modules` are never committed.
