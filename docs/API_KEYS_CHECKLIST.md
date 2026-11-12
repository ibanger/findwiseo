# API keys and environment credentials checklist

This checklist matches the code on branch `phase-8/google-signin`: every variable read by `server/src/config/env.js` and the scripts, checked on 2026-11-12. Email provider: **Resend**.

## Rules

- **Where values go.** Locally: `server/.env` (already created; mode 600, git-ignored). Production: `/srv/findwiseo/shared/server.env`.
- **Never** paste a secret into a chat, issue, commit, screenshot or document. Type it straight into the file in your editor.
- **Separate secrets** for development and production.
- **Checking without revealing anything:** `cd server && npm run check:env` reports each value as "set" or "not set". `npm run check:mail` and `npm run cuelinks -- ping` test a service without printing its key.
- **Shared in chat?** Replace any secret that has ever appeared in a chat or document before relying on it.

## Status

| Area | State |
|---|---|
| MySQL: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME`, `DB_PASSWORD` | ✅ Set, connection verified, migrations 001–008 applied |
| JWT_SECRET | ⬜ Not set yet (development falls back to a built-in development key; production refuses to start without one) |
| Resend email | ⬜ Domain verification and API key needed |
| Google Sign-In | ⬜ Client ID and a newly reset secret needed |
| Gemini | ⬜ New API key needed (optional feature) |
| Cuelinks | ⬜ New API key needed (affiliate links) |

---

## Part 1: Credentials you obtain from a dashboard

### 1. Resend: email (required for launch)
Sends address-confirmation, password-reset, price-alert and contact-form emails, over SMTP.

| Step | Where | What to do |
|---|---|---|
| 1a | https://resend.com (sign up or in) | Free plan: 100 emails/day, 3,000/month ([pricing](https://resend.com/pricing)) |
| 1b | Resend → **Domains** | Add your domain, add the DNS records Resend shows (SPF, DKIM) at your domain registrar, and wait until it says *Verified*. A `@gmail.com` address cannot be verified. |
| 1c | Resend → **API Keys** | Create a key. Sending access is enough. Copy it once; Resend will not show it again. |
| 1d | `server/.env` | `SMTP_PASSWORD=<the Resend API key>` |
| 1e | `server/.env` | `MAIL_FROM=findwiseo <alerts@<your verified domain>>` and `CONTACT_INBOX=<an inbox you read>` |
| 1f | `server/.env` | Switch `MAIL_TRANSPORT=log` to `MAIL_TRANSPORT=smtp` only when you want real emails to be sent |
| 1g | Terminal | `cd server && npm run check:mail`: connects and logs in to Resend, sends **no** email, never prints the key |

The fixed Resend values are already in `.env.example` and are not secret:

```
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=resend
```

Resend documents port 465 (or 2465) for TLS from the start, and 587, 2587 or 25 for STARTTLS ([Resend SMTP](https://resend.com/docs/send-with-supabase-smtp)).
- The server refuses to start if the port and `SMTP_SECURE` disagree, if `SMTP_USER` is not `resend` for Resend, or if `MAIL_FROM` has no email address.
- In production it also refuses `MAIL_TRANSPORT=log`, and `smtp` without `SMTP_HOST` and `MAIL_FROM`.

### 2. Google Sign-In (optional feature; needed if "Continue with Google" is part of launch)
| Step | Where | What to do |
|---|---|---|
| 2a | https://console.cloud.google.com/apis/credentials | Open your OAuth 2.0 client (type: Web application) |
| 2b | Same client → **Authorised redirect URIs** | Exactly `http://localhost:5173/api/auth/google/callback` (local). Later add `https://<your-domain>/api/auth/google/callback`. Authorised JavaScript origins are not needed. |
| 2c | Same client → **Reset secret** | Replace the secret that was shared in chat; copy the new one |
| 2d | APIs & Services → **OAuth consent screen** | Scopes `openid`, `email`, `profile`. While in *Testing*, add your Google account as a test user. |
| 2e | `server/.env` | `GOOGLE_CLIENT_ID=<…apps.googleusercontent.com>` and `GOOGLE_CLIENT_SECRET=<new secret>`. Set both or neither: one without the other stops startup. |
| 2f | `server/.env` (optional) | `GOOGLE_CALLBACK_URL=http://localhost:5173/api/auth/google/callback`. If left empty, it defaults to `APP_URL` + `/api/auth/google/callback`. |
| 2g | Browser | Start backend and Vite, open `http://localhost:5173/login`, click **Continue with Google** |

- Cost: free.
- The client ID is public. The client secret stays on the server and is sent only to Google's token endpoint.

### 3. Gemini: AI shopping assistant (optional feature)
| Step | Where | What to do |
|---|---|---|
| 3a | https://aistudio.google.com/apikey | Delete the key that was shared in chat; create a new one |
| 3b | Decide | Free tier: Google may use prompts to improve its products. Users in the EEA, UK and Switzerland require the paid tier (docs/AI_ASSISTANT.md). |
| 3c | `server/.env` | `GEMINI_API_KEY=<new key>` |
| 3d | Already set (defaults) | `GEMINI_MODEL=gemini-3.5-flash-lite`, `ASSISTANT_DAILY_LIMIT=200`, `GEMINI_TIMEOUT_MS=20000`, `GEMINI_MAX_OUTPUT_TOKENS=1024` |

- Cost: free tier available.
- `AI_API_KEY` is an obsolete name, still read as a fallback. Do not set it.

### 4. Cuelinks: affiliate links, deals and sales (needed for affiliate revenue)
| Step | Where | What to do |
|---|---|---|
| 4a | https://www.cuelinks.com → publisher dashboard → API keys ([docs](https://developers.cuelinks.com/docs/authentication)) | Revoke the key that was shared in chat; create a new one with scopes `write:links`, `read:campaigns`, `read:offers`, `read:transactions` |
| 4b | `server/.env` | `CUELINKS_API_KEY=<new key>` |
| 4c | Cuelinks dashboard → Channels | `CUELINKS_CHANNEL_ID=<the numeric id>`. A channel **name** is rejected. Leave it empty to use your default channel. |
| 4d | Terminal | `cd server && npm run cuelinks -- ping`: shows the account currency and key scopes; never prints the key or your email |
| 4e | Optional, later | Global Postback in the Cuelinks dashboard, with constant parameter `secret` = your `CUELINKS_WEBHOOK_SECRET` (see Part 2) |

- Cost: free for publishers.

### 5. Product feed tokens (when a retailer or network approves you)
- The variable name is your choice, for example `EXAMPLE_FEED_TOKEN=<token>` in `server/.env`.
- Reference it in `server/feeds.config.json` as `${EXAMPLE_FEED_TOKEN}`.
- None exists yet.

---

## Part 2: Values you generate yourself (in your own terminal, never in a chat)

| Variable | Generate with | Notes |
|---|---|---|
| `JWT_SECRET` | `openssl rand -base64 48` | Required in production (32+ characters, not the example value). In `server/.env`, paste it and remove the `#` in front of the line. Changing it later signs everyone out. |
| `CUELINKS_WEBHOOK_SECRET` (optional) | `openssl rand -base64 32` | 24+ characters. Enables `POST /api/webhooks/cuelinks/transactions`. Enter the same value in the Cuelinks postback settings. |
| `DB_PASSWORD` | Already done | Production uses separate MySQL users and passwords (docs/DEPLOYMENT.md) |

---

## Part 3: Settings (not secret), with their values

| Variable | Local value (in `server/.env`) | Production |
|---|---|---|
| `NODE_ENV` | `development` | `production` |
| `PORT` | `4000` | `4000` |
| `CLIENT_ORIGIN`, `APP_URL` | `http://localhost:5173` | `https://<your-domain>` |
| `CLIENT_DIST_DIR` | empty | `/srv/findwiseo/current/client/dist` |
| `TRUST_PROXY` / `LOG_REQUESTS` | `1` / `false` | `1` (or `2` behind a CDN) / `true` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME`, `DB_CONNECTION_LIMIT` | set ✅ | production values |
| `JWT_EXPIRES_IN`, `COOKIE_SECURE` | `2h`, `false` | `2h` (cookies are Secure in production regardless) |
| `DEFAULT_CURRENCY`, `DEFAULT_COUNTRY`, `OFFER_MAX_AGE_HOURS` | `INR`, `IN`, `72` | same |
| `MAIL_TRANSPORT` | `log` until Resend is ready | `smtp` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER` | `smtp.resend.com`, `465`, `true`, `resend` | same |
| `CUELINKS_TIMEOUT_MS` | `3000` | `3000` |
| `SITE_URL` | not in `.env`: a client build setting | `SITE_URL=https://<your-domain> npm run build` |

Not for you to set:
- `FINDWISEO_TEST_DB`, `FINDWISEO_ALLOW_TEST_FIXTURES` and `FINDWISEO_IGNORE_ENV_FILE` are test-only.
- `AI_API_KEY` is obsolete.

No credentials are needed for ECB exchange rates, HTTPS certificates or uptime monitoring.

---

## Step-by-step: collect everything, then enter it once

1. **Resend:** verify your domain (1b; DNS can take a while, so start first), then create a new API key (1c).
2. **Google Cloud:** check the redirect URI and consent screen (2b, 2d), then reset and copy the secret (2c).
3. **Gemini:** create a new key (3a) and decide free or paid tier (3b).
4. **Cuelinks:** create a new key with the four scopes (4a), and note the numeric channel ID (4c).
5. **Your terminal:** `openssl rand -base64 48` for `JWT_SECRET`; optionally `openssl rand -base64 32` for `CUELINKS_WEBHOOK_SECRET`.
6. **Open `server/.env`** (`open -e server/.env`) and fill in, in one edit:
   - `JWT_SECRET` (remove the `#`)
   - `SMTP_PASSWORD`, `MAIL_FROM`, `CONTACT_INBOX`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `GEMINI_API_KEY`
   - `CUELINKS_API_KEY`, `CUELINKS_CHANNEL_ID`, and optionally `CUELINKS_WEBHOOK_SECRET`

   The Resend SMTP host, port, TLS and user lines are already in `.env.example`. Copy them into `server/.env` if they are not there yet.
7. **Verify** (none of these prints a secret):
   - `npm run check:env`: every value set, all checks passed
   - `npm run check:mail`: Resend login OK, no email sent
   - `npm run cuelinks -- ping`: key and scopes OK
   - Browser: **Continue with Google** on `http://localhost:5173/login`
8. **Only then** switch `MAIL_TRANSPORT=smtp`, and send yourself one test email through the app (registration or forgot-password).
