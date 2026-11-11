# API keys and environment credentials checklist

This checklist was built from the variables the code actually reads (`server/src/config/env.js`, scripts, deploy files), checked on 2026-11-12.

**Rules**
- Secrets go only in `server/.env` (local) or `/srv/findwiseo/shared/server.env` (production, mode 600).
- `.env` files are git-ignored. Never paste secrets into chat, issues, commits or screenshots.
- Use **different** secrets for development and production.
- Check your setup without revealing values: `cd server && npm run check:env` prints "set" or "not set" only.

Legend: **Secret** = treat as a password. **Setting** = ordinary configuration, safe to share.

---

## A. Credentials (secrets) you must obtain

### A1. `GEMINI_API_KEY`: Google Gemini (AI shopping assistant)
| | |
|---|---|
| Purpose | Lets the server call Gemini `generateContent` for assistant answers. Never sent to the browser. |
| Mandatory | Optional. Without it the assistant returns 501 and the rest of the site works. |
| Where | Google AI Studio → "Get API key" |
| URL | https://aistudio.google.com/apikey · docs: https://aistudio.google.com/docs/api-key |
| Cost | Free tier available. On the free tier Google may use prompts to improve its products, and EEA, UK and Swiss users require the paid tier (docs/AI_ASSISTANT.md). |
| For launch | Only if the assistant is part of launch |
| Format | `GEMINI_API_KEY=<key exactly as shown in AI Studio>` (one line, no quotes, no spaces) |
| Related settings | `GEMINI_MODEL=gemini-3.5-flash-lite` · `ASSISTANT_DAILY_LIMIT=200` · `GEMINI_TIMEOUT_MS=20000` · `GEMINI_MAX_OUTPUT_TOKENS=1024` |
| Obsolete | `AI_API_KEY`: the old name, still read as a fallback. Do not set both; use `GEMINI_API_KEY`. |

### A2. `CUELINKS_API_KEY`: Cuelinks Publisher API v3 (affiliate links, deals, sales)
| | |
|---|---|
| Purpose | Converts retailer links into tracked affiliate links, and syncs campaigns, coupons and transactions. Sent only in the `Authorization: Token` header from the server. |
| Mandatory | Optional. Without it, offer clicks go straight to the retailer and the Deals page has no Cuelinks offers. |
| Where | Cuelinks publisher dashboard → API keys (developer console) |
| URL | https://www.cuelinks.com (publisher login) · docs: https://developers.cuelinks.com/docs/authentication |
| Required scopes | `write:links`, `read:campaigns`, `read:offers`, `read:transactions`. A legacy key with no scopes has full access. Check with `npm run cuelinks -- ping`. |
| Cost | Free for publishers (Cuelinks pays commission) |
| For launch | Yes, if affiliate revenue is expected at launch |
| Format | `CUELINKS_API_KEY=<key exactly as shown>` |

### A3. `CUELINKS_WEBHOOK_SECRET`: Cuelinks postback shared secret
| | |
|---|---|
| Purpose | Authenticates near-real-time sale updates sent by Cuelinks to `POST /api/webhooks/cuelinks/transactions`. The endpoint is disabled (404) while this is empty. |
| Mandatory | Optional. Hourly API sync works without it. |
| Where | **You create it** (`openssl rand -base64 32`, run in your own terminal), then enter the same value as the constant parameter `secret` in Cuelinks dashboard → Global Postback |
| URL | Setup steps: docs/CUELINKS.md |
| Cost | Free |
| For launch | No |
| Format | `CUELINKS_WEBHOOK_SECRET=<24 or more random characters>`. Fewer than 24 characters stops startup. |

### A4. `SMTP_PASSWORD` (plus SMTP settings): email delivery
| | |
|---|---|
| Purpose | Sends confirmation, password-reset, price-alert and contact emails |
| Mandatory | Required in production (`MAIL_TRANSPORT=smtp`), unless you deliberately set `MAIL_TRANSPORT=disabled` and keep emails queued |
| Where (Resend, your choice) | Resend dashboard → API Keys. For Resend SMTP, **the API key is the password**. |
| URL | https://resend.com · SMTP docs: https://resend.com/docs/send-with-supabase-smtp · pricing: https://resend.com/pricing |
| Cost | Free plan: 100 emails/day, 3,000/month (pricing page, checked 2026-11-12) |
| For launch | Yes. Without email there are no confirmations, password resets or alerts. |
| Format | See section B4 for the full block |

**Sender address:** Resend sends through a domain **you have verified** in Resend (SPF and DKIM DNS records). A `@gmail.com` address cannot be verified by you, so use an address on your own domain, such as `alerts@<your-domain>`.

### A5. `DB_PASSWORD`: MySQL application user
| | |
|---|---|
| Purpose | The password of the database user the server connects as |
| Mandatory | Required in production (startup refuses an empty one). Optional locally only if the local user has no password. |
| Where | **You create it** when creating the MySQL user (`openssl rand -base64 32`) |
| Cost | Free |
| For launch | Yes |
| Format | `DB_PASSWORD=<password>`. Avoid `#` and spaces, or wrap the value in double quotes. |

### A6. `JWT_SECRET`: session signing key
| | |
|---|---|
| Purpose | Signs login sessions. Also derives the keys for click-IP hashing and unsubscribe links. |
| Mandatory | Required in production: at least 32 characters, and not the example value |
| Where | **You create it**: `openssl rand -base64 48` in your own terminal |
| Cost | Free |
| For launch | Yes |
| Format | `JWT_SECRET=<48+ random characters>`. Changing it later signs everyone out and invalidates sent unsubscribe links. |

### A7. `SMTP_USER`: SMTP login name
For Resend this is the literal word `resend` (not secret). Other providers give their own user name.

### A8. Product feed tokens (per approved feed, when you have one)
| | |
|---|---|
| Purpose | Access tokens inside authorised product-feed URLs (`server/feeds.config.json`) |
| Mandatory | Only for feeds that need one |
| Where | The retailer's or network's feed settings, after they approve you |
| Format | A variable name **you choose**, referenced in the feed URL as `${NAME}`. Example: in `feeds.config.json` use `"url": "https://feeds.example/x.csv?token=${EXAMPLE_FEED_TOKEN}"`, and in `.env` set `EXAMPLE_FEED_TOKEN=<token>`. The resolved URL is never logged. |
| Status | **None yet.** No retailer or network feed has been approved. |

### A9. Backup database credentials (production server only)
Not environment variables. They are MySQL option files read by `deploy/backup/*.sh`:
- `/srv/findwiseo/shared/backup.my.cnf` (backup user)
- `/srv/findwiseo/shared/restore.my.cnf`

Both mode 600, format `[client]` / `user=` / `password=` / `host=127.0.0.1`. See docs/DEPLOYMENT.md.

### Services that need NO credential
| Service | Why |
|---|---|
| ECB exchange rates (`npm run jobs -- rates`) | Public file, no key (https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml) |
| Uptime monitoring | Uses the public `/api/health` URL. The monitor's own account is outside the app; no variable. |
| HTTPS certificates | Caddy or certbot obtain them from Let's Encrypt automatically; no key in the app |
| Google Fonts | Public |

---

## B. Settings (not secret), with exact values

### B1. Server and site
| Variable | Local value | Production value | Notes |
|---|---|---|---|
| `NODE_ENV` | `development` | `production` | Production turns on every safety check |
| `PORT` | `4000` | `4000` | |
| `CLIENT_ORIGIN` | `http://localhost:5173` | `https://<your-domain>` | Must be https in production |
| `APP_URL` | `http://localhost:5173` | `https://<your-domain>` | Used in email links; must be https in production |
| `CLIENT_DIST_DIR` | empty | `/srv/findwiseo/current/client/dist` | Node serves the built site (one origin) |
| `TRUST_PROXY` | `1` | `1` (Caddy/nginx) or `2` (CDN + proxy) | |
| `LOG_REQUESTS` | `false` | `true` | |
| `COOKIE_SECURE` | `false` | (forced on in production) | |
| `JWT_EXPIRES_IN` | `2h` | `2h` | Number + `s`, `m`, `h` or `d` |

### B2. Market
`DEFAULT_CURRENCY=INR` · `DEFAULT_COUNTRY=IN` · `OFFER_MAX_AGE_HOURS=72`

### B3. Database
| Variable | Local value | Production value |
|---|---|---|
| `DB_HOST` | `127.0.0.1` | `127.0.0.1` |
| `DB_PORT` | `3306` | `3306` |
| `DB_USER` | the local user you create (e.g. `findwiseo_app`) | `findwiseo_app` (SELECT, INSERT, UPDATE, DELETE only) |
| `DB_NAME` | `findwiseo` | `findwiseo` |
| `DB_CONNECTION_LIMIT` | `10` | `10` |

Migrations run with a separate user that is allowed to change the schema (`findwiseo_migrate`), passed only for that command. See docs/DEPLOYMENT.md.

### B4. Email (Resend example)
```
MAIL_TRANSPORT=smtp          # local development may use: log
MAIL_FROM=findwiseo <alerts@<your-verified-domain>>
CONTACT_INBOX=<inbox that should receive contact-form messages>
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true             # true for 465 (TLS from the start); false for 587 (STARTTLS)
SMTP_USER=resend
SMTP_PASSWORD=<Resend API key>
```
- The variable is **`MAIL_FROM`**. `SMTP_FROM` is not read by the code.
- **Port 465 needs `SMTP_SECURE=true`.** With `false` on port 465 the connection fails.

### B5. Cuelinks settings
| Variable | Value |
|---|---|
| `CUELINKS_CHANNEL_ID` | **A whole number** (the channel's numeric id), or leave empty to use your default Cuelinks channel. A channel **name** such as "FINDWISEO Production" is rejected at startup. Find the id in the Cuelinks dashboard, or via `GET /pub_api/v3/channels` (scope `read:channels`). |
| `CUELINKS_TIMEOUT_MS` | `3000` |

### B6. Client build
| Variable | Where | Value |
|---|---|---|
| `SITE_URL` | Set when building the client (`SITE_URL=https://<your-domain> npm run build`), **not** in server/.env | Writes the Sitemap line into the static robots.txt. When Node serves the site, `/robots.txt` and `/sitemap.xml` come from `APP_URL` instead. |

The client has no API keys: it calls only its own `/api`.

### B7. Test-only (never set in production)
`FINDWISEO_TEST_DB`, `FINDWISEO_ALLOW_TEST_FIXTURES` (integration tests and TEST-ONLY fixtures only).
`MYSQL_OPTIONS_FILE`, `MYSQLDUMP`, `MYSQL` are optional overrides for the backup scripts.

---

## C. Review of the values listed in the request (values not repeated here)

| # | Item | Finding | Action |
|---|---|---|---|
| 1 | `GEMINI_API_KEY` | A real-looking key was pasted into chat | **Delete it in AI Studio, create a new one**, and put the new one only in `server/.env` |
| 2 | `CUELINKS_API_KEY` | A real-looking key was pasted into chat | **Revoke and regenerate it in Cuelinks**, then put it only in `server/.env` |
| 3 | `CUELINKS_CHANNEL_ID` | "FINDWISEO Production" is a name; the code requires the numeric id | Use the numeric id, or leave empty |
| 4 | `SMTP_HOST` | `smtp.resend.com` is correct | — |
| 5 | `SMTP_PORT` | `465` is correct | Also set `SMTP_SECURE=true` |
| 6 | `SMTP_USER` | `resend` is correct | — |
| 7 | `SMTP_PASSWORD` | A real-looking Resend key was pasted into chat, and it looks shorter than a full key | **Revoke it in Resend, create a new key**, and copy it completely |
| 8 | `SMTP_FROM` | Wrong name (the code reads `MAIL_FROM`), and a `@gmail.com` sender cannot be verified in Resend | `MAIL_FROM=findwiseo <alerts@<your-domain>>` after verifying the domain in Resend |
| 9–13 | `DB_*` | Not created yet: the local MySQL root password is still unset | Set the root password, create the database and user (I will give the SQL), then fill these in |
| 14 | `JWT_SECRET` | Still the example placeholder | Generate one with `openssl rand -base64 48` |
| 15 | `CLIENT_ORIGIN` | `http://localhost:5173` is right for local development | Production: `https://<your-domain>` |
| 16 | Others | `APP_URL`, `CONTACT_INBOX`, `MAIL_TRANSPORT`, `SMTP_SECURE`, and optionally `CUELINKS_WEBHOOK_SECRET` and feed tokens. No credentials are needed for ECB rates, uptime monitoring or HTTPS certificates. | See sections A and B |

---

## D. Consolidated collection checklist

Collect everything in one sitting, then enter it into `server/.env` in one edit.

**From external dashboards**
- [ ] **Gemini:** a NEW key from https://aistudio.google.com/apikey (delete the one pasted into chat). Decide free or paid tier.
- [ ] **Cuelinks:** a NEW API key with scopes `write:links`, `read:campaigns`, `read:offers`, `read:transactions` (revoke the one pasted into chat).
- [ ] **Cuelinks:** the numeric channel id (or leave empty).
- [ ] **Resend:** verify your domain (add the DNS records it shows).
- [ ] **Resend:** a NEW API key (revoke the one pasted into chat).
- [ ] **Resend:** the sender address on the verified domain.
- [ ] An inbox address for contact-form messages (`CONTACT_INBOX`).
- [ ] Your domain name (for `APP_URL`, `CLIENT_ORIGIN` and the sender domain).
- [ ] Approved product feed URLs and tokens, when retailers or networks approve you.

**Generated by you, in your own terminal**
- [ ] `JWT_SECRET`: `openssl rand -base64 48`
- [ ] `DB_PASSWORD` for the app user: `openssl rand -base64 32`
- [ ] `CUELINKS_WEBHOOK_SECRET` (optional): `openssl rand -base64 32`
- [ ] Production only: passwords for the `findwiseo_migrate` and `findwiseo_backup` MySQL users

**Then**
1. `cp server/.env.example server/.env && chmod 600 server/.env`, and fill in the values.
2. Run `npm run check:env`. It shows "set" or "not set" for each value, never the values themselves.
3. Run `npm run cuelinks -- ping`. It confirms the Cuelinks key and its scopes.
