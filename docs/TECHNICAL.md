# Technical overview

## Stack

- **Frontend:** React 18, Vite 5, React Router 6. Plain CSS with design tokens in `client/src/styles/global.css`. Inter from Google Fonts.
- **Backend:** Node.js 20.12 or later, Express 4, zod validation, bcryptjs, jsonwebtoken, helmet, express-rate-limit, cookie-parser, cors.
- **Database:** MySQL 8.0 or later, accessed through mysql2 with placeholder parameters.

## Brand and design

- Wordmark: lowercase, bold, text set in Inter (`.wordmark`). The approved logo image is kept at `client/public/brand/findwiseo-logo.png` for reference. It has a white background, so it is not used on coloured surfaces.
- Palette: premium black and white (`--indigo` #111111 for primary, neutral greys for surfaces). The earlier indigo palette is superseded.
- Launch market India, currency INR, language English. Schema and API are currency-aware, so other markets can be added without a schema change.

## Layout

```
client/
  src/
    App.jsx                 routes (16 public and private pages, plus affiliate disclosure)
    components/             Layout, RequireAuth, ProductCard, ErrorBoundary, LegalDraft
    lib/                    api.js (fetch + CSRF), AuthContext.jsx, seo.js (titles and robots)
    pages/                  one file per route
    styles/global.css
  scripts/build-seo.mjs     robots.txt and sitemap.xml from SITE_URL
  test/                     SEO helper tests
server/
  src/
    index.js                start server, graceful shutdown
    app.js                  middleware order and API mount
    config/env.js           environment loading and validation
    db/                     connection pool, migration runner
    middleware/             auth, csrf, rateLimit, validate, errorHandler
    routes/index.js         all API routes in one table
    controllers/            request handling only
    services/               business logic and SQL
    validation/schemas.js   zod schemas for every request body and query
    importers/              CSV parser, rules, database writer (catalogue import)
    utils/                  HttpError, SQL statement splitter
  migrations/001_init.sql
  scripts/import-catalogue.js
  test/                     unit and HTTP tests
docs/                       this folder
```

## Request pipeline

1. Body parser (50 KB limit)
2. Cookie parser
3. Rate limiter on `/api` (600 requests per 15 minutes per IP)
4. Session reader (`optionalAuth`): sets `req.user` from a valid cookie, otherwise anonymous
5. CSRF check on every non-GET `/api` request
6. Route handler: `validate()` runs zod, then the controller, then the service
7. Error handler: known errors map to their status; unknown errors become a generic 500 with no stack trace

Auth routes also have a stricter limit (20 attempts per 15 minutes). The AI assistant is open to everyone and is limited per IP to 6 questions per minute and 50 per day. The contact form is limited to 5 messages per hour per IP. Request bodies over 50 KB get 413.

Rate-limit counters are held in memory, so they apply per server process. A multi-process deployment needs a shared store.

## API summary

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | no | Liveness and database check |
| GET | `/api/csrf` | no | Issue CSRF token and cookie |
| POST | `/api/auth/register` | no | Create account |
| POST | `/api/auth/login` | no | Log in |
| POST | `/api/auth/logout` | no | Clear session cookie |
| GET | `/api/auth/me` | optional | Current user or null |
| PATCH | `/api/auth/profile` | yes | Change display name |
| GET | `/api/products/search` | no | Search: `q` (FULLTEXT, relevance-ranked; LIKE fallback for short terms), `category` (includes subcategories), `brand`, `retailer`, `minPrice`, `maxPrice`, `currency`, `inStock`, `sort`, pagination |
| GET | `/api/products/suggest?q=` | no | Autocomplete: up to 8 catalogue product names and brands |
| GET | `/api/products/compare?ids=` | no | Compare 2 to 4 products |
| GET | `/api/products/:slug` | no | Product with offers and specs |
| GET | `/api/products/:slug/price-history` | no | Recorded price points, up to 365 days |
| GET | `/api/categories` | no | Categories with product counts |
| GET | `/api/brands` | no | Brands with product counts |
| GET | `/api/retailers` | no | Active retailers with current offers, for the retailer filter |
| GET | `/api/deals` | no | Active, unexpired coupons |
| GET | `/api/offers/:offerId/out` | optional | Record click, convert to a Cuelinks link with sub ID `fw<clickId>` when affiliated, else return the retailer URL |
| GET / POST | `/api/wishlist` | yes | List or add |
| DELETE | `/api/wishlist/:id` | yes | Remove by product id |
| GET / POST | `/api/alerts` | yes | List or create price alert |
| DELETE | `/api/alerts/:id` | yes | Delete alert by alert id |
| GET / PUT | `/api/preferences` | yes | Currency, country, email opt-in |
| GET | `/api/assistant/status` | no | Whether the assistant is connected, and which provider and model |
| POST | `/api/assistant/query` | no | Grounded answer from Gemini with verified product cards (501 without `GEMINI_API_KEY`; daily cap; price check) |
| POST | `/api/contact` | no | Queue a contact message |
| POST | `/api/auth/verify-email` | no | Confirm email with a one-time token |
| POST | `/api/auth/resend-verification` | yes | Send a new confirmation link |
| POST | `/api/auth/forgot-password` | no | Request a reset link (same answer for any email) |
| POST | `/api/auth/reset-password` | no | Set a new password with a one-time token; signs out every session |
| GET | `/api/account/export` | yes | Download account data (JSON) |
| DELETE | `/api/account` | yes | Delete the account (password required) |
| POST | `/api/notifications/unsubscribe` | signed link | Stop price alert emails |
| GET | `/api/markets` | no | Supported shopping countries and their currencies |
| GET | `/api/rates` | no | Latest ECB reference rates for estimates (null when older than 7 days) |
| POST / GET | `/api/webhooks/cuelinks/transactions` | shared secret | Cuelinks transaction postback (404 until `CUELINKS_WEBHOOK_SECRET` is set; CSRF-exempt) |

## Data rules

- Only data from authorised sources is stored. The CSV importer is the only way to load catalogue data.
- Money is integer minor units. Prices shown to users come from `product_offers`, never from client input.
- Listing prices compare offers in **one currency only**: the market currency (`DEFAULT_CURRENCY`, INR) unless the request asks for another supported currency. A USD offer is never ranked against INR offers. Only active retailers count, and the "from" price uses in-stock offers.
- Every price sent to the browser carries its currency, and the browser formats it in that currency.
- Supported currencies are defined once, in `server/src/config/currencies.js`.
- Database sessions run in UTC (`SET time_zone = '+00:00'` on every new pooled connection).
- Empty results are shown as empty states. Nothing is generated to fill a page.
- Price history is recorded only from prices that were actually imported.

## Security summary

- Passwords: bcrypt, 12 rounds. Must be 8 to 72 bytes (bcrypt ignores anything after byte 72, so longer values are rejected rather than truncated).
- Unknown emails: login runs a bcrypt comparison against a hash generated at startup with the same cost, so timing does not reveal whether an email exists.
- Sessions carry `users.session_version`; raising it (password reset, deletion) invalidates every session at once.
- Sessions: JWT (HS256, 2 hours by default) in an httpOnly, SameSite=Strict cookie. `Secure` in production. `JWT_EXPIRES_IN` (for example `2h`) sets both the token and the cookie lifetime; an unparseable value stops startup.
- Click records store an HMAC of the visitor IP (key derived from `JWT_SECRET`), never the IP itself or a plain hash that could be reversed.
- `npm run check:env` (in `server/`) reports configuration and database readiness without printing secret values or writing to the database.
- Production refuses to start, with every problem listed, unless all of these hold: `JWT_SECRET` is at least 32 characters and not the development default; `DB_PASSWORD` is set; `CLIENT_ORIGIN` is an https URL; cookies are Secure.
- CSRF: double-submit cookie. The token is compared in constant time, and a valid existing token is reused rather than replaced.
- SQL: every query uses placeholders. Values are never concatenated.
- Headers: helmet defaults. No `X-Powered-By`.
- Errors: no stack traces or SQL text are returned to clients in production.
- Secrets: loaded from environment variables only. `.env` is ignored by git.

Known residual risks (accepted for now, to revisit before launch):

- Logout clears this browser's cookie only. A copied token stays valid until it expires (2 hours) unless the password is reset or the account deleted, which revokes every session.
- Rate limits are per IP only. There is no per-account lockout.
- Registration reveals whether an email is already registered (409). This is a common trade-off for signup forms.
- The CSRF cookie is not signed. A compromised sibling subdomain could set it. Restrict cookies to one origin when deploying.
- The 2-hour session has no refresh. Users are signed out after it expires.
