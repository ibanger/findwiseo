# FINDWISEO development status

Last updated: 12 November 2026. Branch: `feature/platform-admin-support` (based on `feature/legal-identity`, which is based on
`phase-1/foundation`). Nothing on these two branches has been pushed, merged or deployed.

Legend: **Done** = implemented and tested. **Partial** = some of it works; the gap is named. **Not started**. **Blocked** = needs
something only the owner can supply or approve.

## 1. Audit of the repository (12 November 2026)

- Stack: React 18 + Vite (`client/`), Express 4 + MySQL 8.4 (`server/`), the new admin app (`admin/`), deployment files (`deploy/`) and
  docs (`docs/`). CI: GitHub Actions (unit tests on Node 22 and 24, admin app, MySQL integration).
- Database: 10 migrations (`server/migrations/001`–`009`). `009_admin_support.sql` is new and has **not** been applied to any
  database except the local throwaway test database.
- Already working before this round (phases 1–8, merged into `phase-1/foundation`): catalogue import with GTIN rules and
  provenance; authorised CSV feeds; search with suggestions, filters (category, brand, price, in stock), sort (relevance,
  price, name) and pagination; product pages with offers, freshness and price history; comparison of up to 4 products;
  wishlist; price alerts with email; Cuelinks campaigns, offers sync, link conversion, click tracking, transaction sync and
  postback; Gemini assistant grounded in catalogue data with usage limits; email and password accounts, email
  verification, password reset, data export, account deletion, Google sign-in (PKCE, nonce, server-side ID token check);
  ECB currency estimates; server-rendered product metadata with JSON-LD, Open Graph and Twitter tags; sitemap and robots.txt;
  security headers, CSRF, rate limits; deployment files for Caddy or nginx, systemd, cron and backups.
- Legal identity (`feature/legal-identity`, commit `11156f8`, not merged): rewritten About, Contact, Terms, Privacy and
  Affiliate Disclosure pages, plus a new Grievance page; company details centralised in `client/src/lib/company.js`, with
  unverified registry facts hidden.

## 2. This round: what was built

| Item | Status | Where |
|---|---|---|
| Admin API: separate sign-in, 5 roles, server-side permission per route, CSRF, rate limits, audit log, privilege-escalation guards | **Done** | `server/src/routes/admin.js`, `server/src/services/admin/*` |
| Separate admin app: dashboard, support and grievances, coupons, customers, catalogue, affiliate, integrations, audit log, admins | **Done** | `admin/` |
| Support tickets: the contact form stores a ticket with its topic and returns a reference number; inbox email still sent | **Done** | migration 009, `notificationService.js`, `Contact.jsx` |
| Grievance workflow: topics, status, assignment, internal notes, audit | **Done** (handling in the panel) / **Blocked** (delivery to a mailbox, see section 4) | |
| Coupon verification: verified label on Deals, rejected coupons hidden, verified reset when the network changes a coupon | **Done** | `userDataService.js`, `cuelinksSync.js`, `Deals.jsx` |
| Account suspension: blocks password and Google sign-in, invalidates sessions | **Done** | `authService.js`, `auth.js`, `googleAuthController.js` |
| First-admin creation without any default password | **Done** | `npm run admin:create` |
| CI runs the admin app's tests and build | **Done** | `.github/workflows/ci.yml` |
| Docs | **Done** | `docs/ADMIN.md`, this file |

### Files changed this round
Server: `migrations/009_admin_support.sql` (new); `src/routes/admin.js` (new); `src/services/admin/{rbac,adminAuth,adminService}.js`
(new); `scripts/create-admin.js` (new); `test/admin.test.js` (new); `integration/db.integration.mjs`; `src/config/env.js`;
`src/routes/index.js`; `src/controllers/{userController,googleAuthController}.js`; `src/middleware/auth.js`;
`src/services/{authService,notificationService,userDataService}.js`; `src/services/oauth/googleAccounts.js`;
`src/services/affiliate/cuelinksSync.js`; `src/validation/schemas.js`; `scripts/check-env.js`; `package.json`;
`.env.example`; `production.env.example`.
Client: `src/lib/contactTopics.js`, `src/pages/{Contact,Deals}.jsx`, `src/components/GoogleButton.jsx`, `src/styles/global.css`,
`test/legal-identity.test.mjs`.
Admin: the whole `admin/` folder (new). Repository: `.github/workflows/ci.yml`, `docs/ADMIN.md`, `docs/MIGRATIONS.md` (009 backup,
apply, check and rollback), `server/rollback/009_admin_support.down.sql` (tested), `DEVELOPMENT_STATUS.md`.

## 3. Test results (local, 12 November 2026)

| Suite | Result |
|---|---|
| Server unit tests (`server: npm test`) | 184 / 184 pass (11 new admin tests) |
| MySQL 8.4 integration (`server: npm run test:db`, throwaway `findwiseo_test` on port 3307) | 64 / 64 pass (9 new) |
| Client tests (`client: npm test`) | 43 / 43 pass |
| Admin app tests (`admin: npm test`) | 5 / 5 pass |
| Builds | client and admin production builds succeed |
| Browser (headless Chromium, real API on the test database) | Admin sign-in, wrong password, every page as Super Admin on desktop and phone, ticket assign, status and note, coupon verify, reset and verify, support-agent restrictions (sidebar, "Not available", API 403): all pass. axe-core: 0 violations on every admin page on desktop and phone. |
| Dependency audit | admin: 0 vulnerabilities |
| Lint and type checks | None configured in this project |

## 4. Blocked on the owner (cannot be finished in code)

1. **Backend hosting and `/api` routing.** The Vercel site has no backend. Search, deals, accounts, the contact form and the
   admin panel need the Express server hosted (`docs/DEPLOYMENT.md`) and an `/api/*` rewrite from each Vercel project to it.
2. **Contact delivery.** Choose a support mailbox, verify a sending domain in Resend, then set `MAIL_TRANSPORT=smtp`, the
   `SMTP_*` values, `MAIL_FROM` and `CONTACT_INBOX` (`docs/ACCOUNTS_AND_NOTIFICATIONS.md`). Tickets are stored either way.
3. **Admin activation.** Run migration 009 after a backup, set `ADMIN_JWT_SECRET`, run `npm run admin:create`, and choose
   a host for the admin app (for example `admin.findwiseo.com`; there is no custom domain yet).
4. **Company details.** Check the CIN and the rest of the registry details on the MCA portal, then flip `verified` in
   `client/src/lib/company.js`.
5. **Legal review** by an Indian lawyer (DPDP Act and Rules, IT Rules 2021 grievance-officer duty, Consumer Protection
   E-Commerce Rules, the ASCI and CCPA disclosure guidelines). No grievance officer is named until one is appointed.
6. **Credentials.** Cuelinks, Gemini, Google OAuth and Resend credentials go into `server/.env` on the server, entered by the
   owner. The integration code exists; none of it has been tested against the live services in this round.
7. **Paid or optional services** need approval first: Razorpay, push notifications, GA4 (also needs a consent banner), any
   paid product-data provider.

## 5. Not started yet, in suggested order

| # | Item | Notes |
|---|---|---|
| 1 | Recently viewed products and recent searches | Client-side (this device only), no new data collected |
| 2 | Popular searches and search analytics | Needs an events table with a retention period and a privacy policy update |
| 3 | In-app notifications and notification history | Alerts already email; needs a `notifications` table and a UI |
| 4 | Discount display and discount filter | **Needs list prices (MRP) from an authorised source.** None of the current sources supply them, so no discount is shown; nothing is computed |
| 5 | Homepage: featured retailers, popular brands, trending | Must be computed from real clicks or offers; empty states already exist |
| 6 | Admin: product approval, manual coupon entry, homepage content, CSV import from the panel | API and UI |
| 7 | Admin two-factor sign-in (TOTP) | Recommended before more admins are added |
| 8 | Support replies from the panel (through Resend) | Needs item 2 in section 4 first |
| 9 | Browser extension | Separate app, only after the platform is reliable on production |
| 10 | Black-and-white theme | The latest brief says black-and-white; the site uses the Warm Editorial theme you approved on 12 November. Kept as is: say if you want it changed |

## 6. Next exact action

Review the two local branches (`feature/legal-identity`, then `feature/platform-admin-support`), and say whether to push
them and open pull requests into `phase-1/foundation`. Then decide on backend hosting (section 4, item 1), which unblocks most
of the rest.
