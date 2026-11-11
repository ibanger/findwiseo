# Verification

## Current status (Phases 1–7, local machine, 2026-11-12)

Run on macOS (arm64), Node 26.13, npm 11.20, with dependencies from the committed lockfiles. MySQL checks ran against a **throwaway MySQL 8.4.13 instance** (127.0.0.1:3307, its own data folder, `--no-defaults`), never against the main local MySQL service.

| Check | Result |
|---|---|
| Server unit and HTTP tests (`npm test`) | 158 tests: 158 pass, 0 fail, 0 skipped |
| Client tests (`npm test`) | 22 tests: 22 pass, 0 fail, 0 skipped |
| Client production build | exit 0; entry JS 192 KB (62.5 KB gzip), pages split into separate chunks |
| MySQL integration (`npm run test:db`, schema rebuilt from 001 to 007) | 47 tests: 47 pass, 0 fail, 0 skipped |
| `npm audit` server and client | 0 vulnerabilities each |
| Environment check (`npm run check:env`) | all required checks passed; 7 migrations applied, none pending |
| Browser audit: 21 pages, signed out and in, at 360, 768 and 1280 px (Chromium, axe-core 4.14 WCAG 2.1 A/AA) | 63 checks: no horizontal overflow, no console errors, 0 accessibility violations, after fixing link underlines, header button contrast, a table overflow and a no-image layout |
| Server-rendered SEO on a running server | product title, canonical URL, Product and Breadcrumb JSON-LD; 404 and noindex for unknown products; sitemap.xml; robots.txt; CSP, HSTS and request-id headers |
| Backup and restore drill (`deploy/backup/*.sh`) | 20 of 20 tables identical after restore; migration history intact; overwrite refused without `--yes` |
| Live ECB rates job | 29 currencies parsed and stored (2026-11-11) |
| CI on GitHub (`phase-1/foundation`) | green; later branches not pushed yet |

Not verified:
- live Gemini and Cuelinks calls: no keys configured
- real SMTP delivery: no provider chosen
- real product feeds: none authorised yet
- your main local MySQL database: root password not set
- any deployment

The sections below record the earlier sandbox round and are kept for history.

This file separates what has been **executed** from what has **not**. A result is only listed as passing if a command was run and its output was checked. Commands and expected results are given so you can reproduce each one.

## Status at a glance

- **Not verified in this environment:** `npm install`, the Vite production build, the full 80-test server run with zero skips, every MySQL check (migration and CSV write path), and the browser checks.
- **Verified here:** the server and client unit tests that need no installed packages, a temporary zod-linked run of the server suite, syntax checks, and a static import-resolution check.
- **Not a pass:** skipped tests. Six HTTP tests skip because Express is not installed. They are reported as skipped, never counted as passing.

## Counts (this round)

| Suite | Tests defined | Passed | Failed | Skipped | Where it ran |
|---|---|---|---|---|---|
| Server unit tests (csv, catalogueRules, pure-modules, security, env, schemas, data-integrity) | 74 | 74 | 0 | 0 | Sandbox, with zod linked temporarily from a preinstalled copy (see "Why zod needed a workaround") |
| Server HTTP tests (`test/app.test.js`) | 6 | 0 | 0 | 6 | Not run. Express is not installed in the sandbox |
| **Server total** | **80** | **74** | **0** | **6** | |
| Client tests (`client/test/seo.test.mjs`) | 6 | 6 | 0 | 0 | Sandbox |
| MySQL integration (`server/integration/db.integration.mjs`) | not counted | 0 | 0 | 0 | **Not run.** No MySQL server. Syntax checked only |

Without the zod link, the sandbox run is: 59 pass, 1 test file fails to load (the 15 schema tests never execute), and 6 skipped. That is the state of the project **as shipped** in this sandbox.

## Why 80 are defined but 66 are reported as shipped

Both numbers are correct. They count different things.

| Count | Value | How it arises |
|---|---|---|
| Server tests defined in the test files | 80 | 10 security, 5 data-integrity, 9 pure-modules, 10 csv, 6 env, 19 catalogueRules, 6 app (HTTP), 15 schemas |
| Server tests in files that load without zod | 65 | 80 minus the 15 schema tests |
| Result of `node --test` as shipped | 66 entries | 59 pass + 6 skipped (HTTP) + 1 file-load failure (`test/schemas.test.js`, `ERR_MODULE_NOT_FOUND` for zod) |
| Result of `node --test` with zod present | 80 tests | 74 pass + 6 skipped (HTTP, needs Express) |

`node --test` reports one entry per test and one entry per test file that fails to load. A file that fails to load hides every test inside it, so 66 entries is not 66 tests. After a successful `npm install`, every file loads. The expected result is 80 tests, 80 pass, 0 fail, 0 skipped. That result has **not** been observed, because the install could not run here.

The six skipped tests in `test/app.test.js` are never counted as passes.

## What was actually executed (this round)

| Check | Command | Result |
|---|---|---|
| Server suite, zod linked temporarily | `cd server && node --test` | 80 defined: 74 pass, 0 fail, 6 skipped |
| Server suite, as shipped (no zod) | `cd server && node --test` | 59 pass, 1 file fails to load (`test/schemas.test.js`, `ERR_MODULE_NOT_FOUND` for zod), 6 skipped |
| New data-integrity tests | `cd server && node --test test/data-integrity.test.js` | 5 pass, 0 fail |
| Client tests | `cd client && node --test` | 6 pass, 0 fail |
| Syntax check of server, script, test and integration files | `node --check` on each file | 0 failures |
| Static import check, server tree | script in `/tmp`, every relative import matched to a named export | 67 import sites, 0 problems |
| Static import check, client tree | same script on `client/src`, `client/scripts`, `client/test` | 56 import sites, 0 problems |
| Seed-data check on migrations | grep for `INSERT`, `REPLACE`, `LOAD DATA` | none found |
| Import template | inspected | header row only, no data rows |

Earlier-round results that are **not re-run this round**: an esbuild bundle of the client entry point (esbuild is not on PATH in this sandbox, so it could not be repeated). It is not counted here.

## What was NOT executed

| Check | Why |
|---|---|
| `npm install` (server and client) | Blocked by policy. `npm view zod version` through the configured proxy returned **HTTP 403 from the gateway** for `registry.npmjs.org:443` (proxy status: `connect_rejected`, "policy denial or other refusal"). The default npm config bypasses the proxy via `NO_PROXY` and fails DNS. The proxy README says not to retry policy denials, so the install was not retried or routed around. |
| Full Vite production build (`npm run build`) | Vite and `@vitejs/plugin-react` are not installed anywhere on this machine, and the install is blocked (see above). Not a substitute: esbuild is not a Vite build. |
| HTTP tests (6) | Express, mysql2, bcryptjs, jsonwebtoken, helmet, cookie-parser, cors, express-rate-limit and react-router-dom are not installed anywhere on this machine. |
| Migration `001_init.sql` on MySQL 8 | No MySQL server. The Docker daemon starts here, but pulling `mysql:8.0` from `registry-1.docker.io` returned **HTTP 403 (Forbidden)**, so no MySQL image is available. No local `mysqld` or `mysql` binary exists. |
| Migration runner and `--status` mode | Needs a database. |
| CSV import write path (`writeCatalogueRows`) | Needs a database. The parser and rules are tested; the writer and its transaction are not. |
| `npm run test:db` (MySQL integration suite) | Needs MySQL and `FINDWISEO_TEST_DB=1` with a database name ending in `_test`. |
| Browser checks (layout, keyboard, screen reader, navigation) | No browser available. |

## Why zod needed a workaround

`server/src/validation/schemas.js` imports `zod`, which is declared in `server/package.json`. Without `npm install`, `node_modules/zod` does not exist, so Node cannot resolve the import. The schema test file fails at load time with `ERR_MODULE_NOT_FOUND`, and its 15 tests never run. That is why the unmodified run reports one failing file instead of 15 failing tests.

For the zod-linked run, a preinstalled `zod` 3.25.76 from `/opt/npm-tools` was linked into `server/node_modules` temporarily and then removed. The declared range is `^3.23.8`, so this is close but not the same install. Confirm after `npm install`.

## Why the six HTTP tests are skipped

`test/app.test.js` loads `src/app.js`, which imports Express and, through the routes, mysql2, jsonwebtoken and bcryptjs. When any of these is missing, each test is marked `skip` with the reason. The tests need no database: every case is rejected before a query is made.

## Dependencies: declared versus imported

- **Server:** imports `bcryptjs`, `cookie-parser`, `cors`, `express`, `express-rate-limit`, `helmet`, `jsonwebtoken`, `mysql2`, `zod`. All nine are declared. `dotenv` is no longer used and is not declared.
- **Client:** imports `react`, `react-dom/client`, `react-router-dom`, `vite`, `@vitejs/plugin-react`. All are declared.

## Route table (from `client/src/App.jsx`)

Route definitions: 18 paths plus a catch-all `*` for NotFound. The brief said 16 pages; the code has 18 real routes, because `discover` and `discover/:category` share one component and the private pages are counted separately.

| Path | Page | Access | Backend calls (from client code) | Verified here |
|---|---|---|---|---|
| `/` | Home | public | catalogue read endpoints | Static only |
| `/discover`, `/discover/:category` | Discovery | public | category and product read endpoints | Static only |
| `/search` | Search | public | product search endpoint | Static only |
| `/product/:slug` | ProductDetail | public | product detail and price-history endpoints | Static only |
| `/assistant` | Assistant | public | assistant endpoint (returns 501 by design) | Static only |
| `/compare` | Compare | public | compare endpoint | Static only |
| `/deals` | Deals | public | deals endpoint | Static only |
| `/price-tracking` | PriceTracking | public | price-tracking endpoints | Static only |
| `/login` | Login | public | auth login endpoint | Static only |
| `/register` | Register | public | auth register endpoint | Static only |
| `/about` | About | public | none | Static only |
| `/contact` | Contact | public | none | Static only |
| `/privacy` | Privacy (draft) | public | none | Static only |
| `/terms` | Terms (draft) | public | none | Static only |
| `/affiliate-disclosure` | AffiliateDisclosure (draft) | public | none | Static only |
| `/wishlist` | Wishlist | login required | wishlist endpoints | Static only |
| `/dashboard` | Dashboard | login required | user data endpoints | Static only |
| `/profile` | Profile | login required | preferences endpoint | Static only |
| `*` | NotFound | public | none | Static only |

"Static only" means the paths and methods were matched to the server route table by reading the code. No page has been opened in a browser, and no request has been made against a running server. The brief's 16 pages and this table do not match one-to-one; this table is the code's truth.

Nothing on these pages is backed by seeded or invented data. Migrations contain no `INSERT` statements, and the import template is header-only.

## Test fixtures (test-only data)

`server/test-fixtures/` holds fabricated rows used only by the MySQL integration suite. Every product and retailer slug starts with `test-only-`, every URL uses the reserved `.invalid` domain, and every name begins with "TEST ONLY". The import CLI refuses these rows when `NODE_ENV=production`. Otherwise it refuses them unless `FINDWISEO_ALLOW_TEST_FIXTURES=1` is set and `DB_NAME` ends in `_test`. None of this has been run against MySQL yet.

## Reproduce on your machine

Run these in order from the project root. Expected results are what the commands are designed to report. Exact wording of the migration and import output was checked against the source code, not against a live run.

```bash
# 1. Install both projects
cd server && npm install
cd ../client && npm install

# 2. Server unit and HTTP tests. Expect: 80 tests, 0 fail, 0 skipped
cd ../server && npm test
#    If any test is skipped, a dependency is missing. A skip is not a pass.

# 3. Client tests. Expect: 6 tests, 0 fail
cd ../client && npm test

# 4. Real production build. Expect: exit 0 and a dist/ folder
cd ../client && npm run build
#    Optional: SITE_URL=https://your-domain.example npm run build  (also writes sitemap.xml)

# 5. Database. Requires MySQL 8.0+ and a .env in server/ (never commit it)
cd ../server
npm run migrate:status   # expect a line "pending  001_init.sql"
npm run migrate          # expect "applied  001_init.sql"
npm run migrate:status   # expect a line "applied  001_init.sql"
npm run migrate          # expect "No pending migrations."

# 6. MySQL integration suite. Use a SEPARATE test database whose name ends in _test.
#    The suite drops all tables in that database first.
cd ../server
FINDWISEO_TEST_DB=1 DB_NAME=findwiseo_test npm run test:db
#    Expect: all tests pass, 0 fail, 0 skipped.

# 7. Catalogue import, dry run then write (authorised data only)
npm run import:catalogue -- path/to/file.csv
#    Expect "Valid: N offer row(s) ..." then "Dry run. Re-run with --commit ..."
npm run import:catalogue -- path/to/file.csv --commit
#    Expect "Committed: {...}"
```

If step 2 reports skipped tests, the dependencies are not installed. If step 6 is run against a database whose name does not end in `_test`, it must refuse to run. Do not point it at production.

## Manual checks still to do

- **Route walk-through:** open each route at `npm run dev`. Check the tab title, that real data or an empty state is shown, and that no price, product, review or coupon is invented.
- **Responsive layout:** check 360 px, 768 px and 1280 px widths.
- **Keyboard and screen reader:** tab order, visible labels, focus outlines. Run an automated accessibility checker on each page.
- **Account flow:** register, log out, log in. Check cookie flags in developer tools: `fw_session` is `HttpOnly` and `SameSite=Strict`; `fw_csrf` is `SameSite=Strict`.
- **Rate limit:** 21 login attempts in 15 minutes should give 429 on the last one.
- **Production refusal:** start with `NODE_ENV=production` and a missing or short `JWT_SECRET`. Startup should fail with a clear message. The env tests cover this in a child process.

## Known gaps (not verification failures)

- No password reset, email verification, admin area, or account deletion.
- Cuelinks is not integrated. Clicks go to the plain retailer URL.
- The AI assistant returns 501 by design.
- Email is queued, not sent.
- Privacy, Terms and Affiliate Disclosure are drafts pending legal review.
- Known security residuals: JWT cannot be revoked before expiry; rate limits are per IP; registration reveals whether an email exists; the CSRF cookie is not signed; there is no session refresh.
