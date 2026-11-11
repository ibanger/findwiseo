# Cuelinks integration: status and design

## Status

**Not integrated.** The adapter seam is in place. No Cuelinks endpoint is called, no affiliate link is generated, and no Cuelinks data is stored. Clicks go to the plain retailer URL.

## Two separate concerns

1. **Affiliate link generation.** Turning a retailer product URL into a tracked link. Implemented in `server/src/services/retailerIntegrations/`.
2. **Product catalogue ingestion.** Loading products, offers and prices. Implemented as the CSV importer (`docs/CATALOGUE_IMPORT.md`).

Cuelinks may support the first. Public Cuelinks help states that its API **does not offer merchant product feeds**, so it cannot be the source of the catalogue. Do not assume otherwise.

## What exists

- `retailerIntegrations/index.js`: the adapter interface and a resolver. It uses an adapter only if it is registered **and** reports itself configured. Any failure falls back to the plain URL.
- `retailerIntegrations/cuelinks.js`: a placeholder adapter. `isConfigured()` is true only when `CUELINKS_API_KEY` and `CUELINKS_CHANNEL_ID` are set. `buildAffiliateUrl()` throws "not implemented" until the official documentation is available.
- `clickService.js`: records each outbound click, then returns the URL from the resolver.

Tests: `server/test/pure-modules.test.js` checks the fallback behaviour and that an unconfigured adapter is never called.

## What is needed before implementing

- The official Cuelinks API documentation, supplied by you. The documentation site was not reachable from the build environment, so no endpoint has been taken from it.
- Confirmation of which endpoints your key may call, and the rate limits.
- Whether a sandbox or test environment exists.
- The sub-ID scheme you want, so clicks can be matched to users and offers.
- Your Channel ID, stored only in server environment variables.

Public help pages describe these API groups (to be confirmed against the official documentation): link generation, offers within a date range, campaigns, and reporting of transactions.

## Security rules for the integration

- Keys stay in server environment variables. They are never sent to the browser and never written to logs.
- Affiliate links are created on the server, not in the browser.
- Add a disclosure before any affiliate link goes live (`/affiliate-disclosure` is currently a draft).
