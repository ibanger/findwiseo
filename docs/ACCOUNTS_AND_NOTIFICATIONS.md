# Accounts, alerts, notifications and markets

## Accounts

| Flow | Endpoint | Notes |
|---|---|---|
| Register | `POST /api/auth/register` | Creates the account, signs in, and queues a confirmation email (link valid 24 h). |
| Confirm email | `POST /api/auth/verify-email` `{ token }` | One-time. Price alerts are emailed only to confirmed addresses. |
| Resend confirmation | `POST /api/auth/resend-verification` | Signed in. Replaces any unused link. |
| Forgot password | `POST /api/auth/forgot-password` `{ email }` | Always 202 with the same message, so it never reveals whether an email has an account. |
| Reset password | `POST /api/auth/reset-password` `{ token, password }` | One-time, 1 hour. Raises `users.session_version`, which **signs the account out on every device**. Also counts as email confirmation. |
| Export data | `GET /api/account/export` | Signed in. JSON with account, preferences, wishlist, alerts, outbound clicks and emails (no password, token or IP hashes, and no email bodies). |
| Delete account | `DELETE /api/account` `{ password }` | Signed in, password re-checked. Removes account, wishlist, alerts, preferences, tokens and emails to the account. Click records stay, with no user link. All sessions end. |
| Unsubscribe | `POST /api/notifications/unsubscribe` `{ u, t }` | From the link in alert emails. Signed per user (HMAC); no login needed. The page needs a click, so mail scanners cannot unsubscribe anyone. |

All of these use the strict auth rate limit (20 per 15 minutes per IP). One-time tokens are 32 random bytes. Only their SHA-256 hash is stored, and they are marked used atomically.

## Price-drop alerts

`npm run jobs -- alerts`, run after every import or feed sync:
- An alert fires when the cheapest fresh, in-stock offer in the alert's currency, from an active retailer, is at or below the target.
- It fires again only for a lower price. Once the price goes back above the target, the next drop fires again.
- Users who are unconfirmed or have opted out are skipped and counted.

## Email (outbox)

Messages are queued in `notification_outbox` and sent by `npm run jobs -- notifications`.
- Each message is claimed before sending, so two runs never send it twice.
- Retries happen after 5, 10, 20 and 40 minutes. After 5 attempts the message is marked failed with the error.
- Contact-form messages go to `CONTACT_INBOX`, with Reply-To set to the sender.

| `MAIL_TRANSPORT` | Behaviour |
|---|---|
| `smtp` (production default) | Any provider's SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, plus `MAIL_FROM`. Uses nodemailer 10.2.1 (pinned, no dependencies). |
| `log` (development default) | Prints messages, including one-time links, to the console. **Refused in production.** |
| `disabled` | Nothing is sent; messages stay queued. |

`APP_URL` (https in production) is the site address used in every link.

## Markets and currencies

- **Markets** (`server/src/config/markets.js`): IN (INR), US (USD), GB (GBP), DE, FR and IE (EUR). The shopper picks a country in the header.
- Only offers from retailers selling to that country are shown, and they are priced in that country's currency.
- `retailers.country` is NULL for existing retailers, and NULL counts as the launch market (`DEFAULT_COUNTRY`, IN). Set the country when you add retailers for other markets.
- **Estimates in other currencies** use the European Central Bank's euro reference rates:
  - fetched by `npm run jobs -- rates`, once a day after 16:00 CET
  - shown as "≈ $12.34 est." next to the real price
  - never used for stored prices, sorting, filters or alerts
  - shown only while the latest rate is at most 7 days old
- The ECB says the rates are "published for information purposes only".

## Cron (example)

```
15 */6 * * *  cd /srv/findwiseo/server && npm run -s sync:feeds -- --commit && npm run -s jobs -- alerts
*/5 * * * *   cd /srv/findwiseo/server && npm run -s jobs -- notifications
30 17 * * 1-5 cd /srv/findwiseo/server && npm run -s jobs -- rates
0 * * * *     cd /srv/findwiseo/server && npm run -s cuelinks -- sync-all
```
