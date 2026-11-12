# FINDWISEO Admin panel

A separate application (`admin/`) for the operations team, backed by the admin API (`/api/admin`, in `server/src/routes/admin.js`).

## Security model

| Control | How |
|---|---|
| Separate sign-in | Own table (`admin_users`), own bcrypt passwords (12–72 characters), own cookie `fw_admin` (HttpOnly, SameSite=Strict, Secure in production, Path `/api/admin`, 8 hours), own signing secret `ADMIN_JWT_SECRET` with audience `findwiseo-admin`. A customer session never grants admin access. |
| Session checks | Every request re-reads the admin row. Deactivating an admin, or changing their role, raises `session_version` and signs them out at once. |
| Permissions | Five roles mapped to permissions in `server/src/services/admin/rbac.js`. Every route names its permission and the server checks it. The sidebar only hides links; it is not the protection. |
| Privilege escalation | Only Super Admins manage admins. Nobody changes their own role or status. The last active Super Admin cannot be demoted or deactivated. |
| CSRF | Every write needs the `X-CSRF-Token` header (the same double-submit check as the customer API). |
| Rate limits | Sign-in: 10 per IP per 15 minutes, 5 failures per admin email per hour. Writes: 60 per minute. |
| Audit | Every sign-in and change writes to `admin_audit_log` (who, what, target, before/after, keyed hash of the IP) in the same transaction as the change. |
| Caching and indexing | Admin API responses are `Cache-Control: no-store`. The admin site sends `noindex`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`. |
| Switched off by default | In production, without `ADMIN_JWT_SECRET` every `/api/admin` request returns 503. |

The admin address is not secret and does not need to be: protection comes from the controls above.

## Roles

| Role | Can |
|---|---|
| Super Admin | Everything, including managing admins |
| Operations Admin | Support tickets, coupons, customer status, catalogue, affiliate, integrations, audit log |
| Product Manager | Coupons (review), catalogue, affiliate |
| Support Agent | Support tickets, customer list |
| Analyst | Dashboard, coupons (read), catalogue, affiliate (aggregates only; no customer records) |

## What it does today

- **Dashboard:** database counts only (accounts, catalogue, freshness, coupons, clicks, open tickets, commission as reported by the network, per currency).
- **Support & grievances:** contact-form messages are now stored as tickets with a topic (general, partnership, privacy, grievance, legal). Status, assignment and internal notes. Replies are sent from the support mailbox, not from the panel.
- **Coupons:** review queue. *Verified* shows a "Verified" label on the public Deals page; *Rejected* hides the coupon, and that survives later syncs. If Cuelinks changes a verified coupon's code, text or dates, it returns to *Awaiting review*.
- **Customers:** search, and suspend or reactivate an account. A suspended account is signed out everywhere and cannot sign in with a password or Google.
- **Catalogue:** products with GTIN, offers and freshness; retailers with their Cuelinks programme status. Read-only, because data comes only from authorised imports.
- **Affiliate:** clicks per day, top retailers, network-reported transactions, and whether each was matched to a click.
- **Integrations:** which integrations are configured (yes or no, never the key), sync state and recent imports.
- **Audit log** and **Admins** (Super Admin).

Not built yet (see `DEVELOPMENT_STATUS.md`): product approval and manual editing, homepage banners and featured content, search analytics, support replies from the panel, and two-factor sign-in for admins.

## Setup

1. Apply the migration: `cd server && npm run migrate` (adds the tables and columns from `009_admin_support.sql`; additive only). **Production: only after a backup, and with approval.**
2. Set `ADMIN_JWT_SECRET` in `server/.env`: at least 32 random characters, different from `JWT_SECRET` (`openssl rand -base64 48`). Restart the server.
3. Create the first Super Admin on the server: `npm run admin:create -- --email you@your-domain --name "Your Name" --role super_admin`. The password is typed at a hidden prompt.
4. Add further admins from the **Admins** page.

## Running and deploying the admin app

- Development: `cd admin && npm install && npm run dev` opens http://localhost:5174, with `/api` forwarded to `http://localhost:4000` (override with `ADMIN_API_PROXY`).
- Production (for example `admin.findwiseo.com`): build with `npm run build` and serve `admin/dist`. **The admin host must forward `/api/*` to the same Express backend** so cookies stay same-origin. On Vercel that is a rewrite from `/api/:path*` to the backend's public URL, which can only be added once the backend is hosted. Nginx and Caddy work the same way, with the proxy rules the customer site already uses.
- The backend's `CLIENT_ORIGIN` (CORS) does not need to change when the admin host proxies `/api`.

## Tests

- `server/test/admin.test.js`: roles, token binding, CSRF, permission checks and privilege escalation, with no database.
- `server/integration/db.integration.mjs` (the "admin:" tests): migration, first admin, audit rows, last-Super-Admin guard, tickets from the contact form, coupon verification and the sync rule, account suspension.
- `admin/test/admin-app.test.mjs`: sidebar by role, money and counts never shown as zero, noindex and no-framing, and the app uses no browser storage.
