# Cuelinks integration

## Status

**Implemented and tested against the documented API. Not yet run against your live Cuelinks account,** because no API key is configured in this repository. Run `npm run cuelinks -- ping` after adding the key (below) to confirm access.

## Source of truth

Everything here follows the official **Cuelinks Publisher API v3** documentation at <https://developers.cuelinks.com/docs>, read on 2026-11-11. The legacy v2 docs (cuelinks.docs.apiary.io) could not be reached and are not used.

| Fact | Where it is documented |
|---|---|
| Base URL `https://developers.cuelinks.com/pub_api/v3` | /docs, /docs/reference |
| Auth header `Authorization: Token <key>` (no "Bearer") | /docs/authentication |
| Scopes: `write:links`, `read:campaigns`, `read:offers`, `read:transactions`, and others | /docs/authentication |
| `POST /links/convert`: `url` (required), `channel_id`, `subid`…`subid5`, `referral_url`, `shorten`. Returns `tracking_url`, `affiliated`, `campaign`. | /docs/reference/links/convert |
| `GET /campaigns`: `country_id` (India = 252), `access_status`, `deeplink_allowed`, `sub_ids_allowed` | /docs/reference/campaigns |
| `GET /offers`: coupons and deals with `tracking_url`, `start_date`, `end_date` | /docs/reference/offers |
| `GET /transactions`: `status`, `sale_amount`, `user_commission`, `currency`, `sub_id`, `updated_since` | /docs/reference/transactions |
| Postbacks: dashboard-configured, GET or POST, constant parameter as shared secret, up to 10 retries on non-2xx, order not guaranteed | /docs/reference/webhooks |
| Errors `{ "error": "..." }`; 401, 403, 404, 422, 429 (with `limit`, `used`, `resets_at`), 500 | /docs/errors |

**What Cuelinks does not provide:** product catalogues, product feeds or product prices. The docs list no such endpoint. Product data comes only from authorised feeds and imports (`docs/CATALOGUE_IMPORT.md`).

**What the docs do not state, so the code does not assume it:**
- numeric rate limits
- any way to build affiliate links without calling the API
- length or character limits for `subid`
- the time zone of offer dates

## How it works

### Outbound clicks (affiliate links)

1. The shopper clicks **View offer**. The server records the click in `affiliate_clicks`.
2. The click id becomes the sub ID, `fw<clickId>`. It is short and alphanumeric, because no subid limits are documented.
3. The server calls `POST /links/convert` with the retailer product URL, `subid`, and `channel_id` if `CUELINKS_CHANNEL_ID` is set. Without it, Cuelinks uses your default channel.
4. If Cuelinks answers `affiliated: true` with an https `tracking_url`, the shopper goes there. Otherwise (no active campaign, or no access yet) the shopper goes straight to the retailer, with no extra redirect.
5. The click row records `network`, `affiliated`, `network_campaign_id` and `sub_id`.
6. Any failure, including a timeout (`CUELINKS_TIMEOUT_MS`, default 3000 ms), falls back to the plain retailer URL. A Cuelinks outage never blocks a shopper.

Links are converted per click, so each carries its own sub ID. The docs describe no link-caching rules, so none is applied.

### Transactions and sub-ID matching

- `npm run cuelinks -- sync-transactions` reads `GET /transactions`. The first run uses the API default (the last 7 days). After that, each run continues from the newest `updated_at` already received, using `updated_since`, so late validations are picked up. Use `--since YYYY-MM-DD` to backfill.
- Each transaction whose `sub_id` is `fw<clickId>` for a recorded click is linked to that click (`affiliate_transactions.click_id`).
- Amounts are stored in minor units, in the currency Cuelinks reports (your account's reporting currency, `INR` or `USD`).

### Postbacks (near real time)

Endpoint: `POST /api/webhooks/cuelinks/transactions`. GET is also accepted, but POST is recommended, because a GET puts the secret in URLs and logs.

- It is disabled (404) until `CUELINKS_WEBHOOK_SECRET` (24+ characters) is set.
- Configure the Transaction Update postback in the Cuelinks dashboard:
  - Map macros to parameters with the same names: `transaction_id={transaction_id}`, `status={status}`, `campaign_id={campaign_id}`, `campaign_name={campaign_name}`, `sale_amount={sale_amount}`, `user_commission={user_commission}`, `currency={currency}`, `aff_sub={aff_sub}`, `transaction_date={transaction_date}`.
  - Add a constant parameter `secret` set to your `CUELINKS_WEBHOOK_SECRET`.
- The secret is compared in constant time. The endpoint is exempt from CSRF, because it is server to server.
- Postback order is not guaranteed, so a postback never overwrites a record from the API. The next API sync reconciles every field.

### Campaigns

`npm run cuelinks -- sync-campaigns` stores campaigns for the market country (India: `country_id=252`). Each campaign is linked to a retailer whose website domain matches the campaign domain.

### Offers → Deals page

`npm run cuelinks -- sync-offers` (run after `sync-campaigns`) writes Cuelinks coupons and deals into `coupons`, with `source='cuelinks'` and the offer's own `tracking_url`.
- An offer for a campaign that was not synced is skipped.
- A campaign with no matching retailer gets a retailer created from the campaign's own name and URL.
- Offers that Cuelinks stops listing are switched off, not deleted.
- An empty response from Cuelinks never switches everything off.
- Offer dates are read as whole days in **Indian Standard Time**. This is our display rule, because the API gives dates with no time zone.
- Dates beyond MySQL's `TIMESTAMP` range (after 2038-01-19) are stored as "no end date".

### Reporting

`npm run cuelinks -- report [--days 30]` summarises local clicks (total, affiliated, plain) and transactions by status, with sale and commission totals and how many matched a click.

## Configuration (server/.env only, never committed)

| Variable | Required | Purpose |
|---|---|---|
| `CUELINKS_API_KEY` | yes | The key needs scopes `write:links`, `read:campaigns`, `read:offers` and `read:transactions`. A legacy key with no scopes has full access. |
| `CUELINKS_CHANNEL_ID` | no | Channel for converted links. Defaults to your Cuelinks default channel. |
| `CUELINKS_WEBHOOK_SECRET` | no | Enables the postback endpoint. 24+ random characters. |
| `CUELINKS_TIMEOUT_MS` | no | Link-conversion timeout, 500–30000 ms (default 3000). |

The key is only ever placed in the `Authorization` header. It is never logged, returned to the browser, put in a URL, or included in an error message.

## Running it

```bash
cd server
npm run cuelinks -- ping              # confirms the key, shows reporting currency and scopes (email is not printed)
npm run cuelinks -- sync-all          # campaigns, offers, transactions
npm run cuelinks -- report
```

Schedule `sync-all` with cron, for example hourly.

## Before going live

- Finalise the affiliate disclosure (`/affiliate-disclosure` is still a draft pending legal review). The product page and Deals page already link to it and label affiliate links.
- Check in the Cuelinks dashboard that your key has the four scopes above.
- Confirm with Cuelinks whether calling `links/convert` once per click fits your plan's rate limits. The docs say limits "scale with your plan" but give no numbers.
