# Catalogue import

Imports products, retailers and offers from a CSV file you are authorised to use.

## Principles

- **Only the rows in your file are written.** The tool never creates sample, placeholder or demo records.
- **Nothing is written unless every row is valid.** Validation runs on the whole file first.
- **Dry run by default.** `--commit` is required to write.
- **Every price is traceable.** Each offer stores `source_ref` (file name and line number).
- **Price history is recorded only from real imported prices.** A row is added when a price is new or has changed. No back-filling.

Authorised sources include a retailer's own feed, an affiliate network report you are entitled to, or data you have permission to publish. **Do not use data scraped from retailer websites** unless the retailer has given permission.

## Usage

From `server/`:

```bash
npm run import:catalogue -- path/to/catalogue.csv            # validate only
npm run import:catalogue -- path/to/catalogue.csv --commit   # validate, then write
```

A blank template with only the header row is at `server/import-templates/catalogue-template.csv`.

## Columns

| Column | Required | Rules |
|---|---|---|
| `product_slug` | yes | Lower-case letters, digits and hyphens. Unique per product. |
| `product_name` | yes | Up to 300 characters. Must match across all rows for the same slug. |
| `brand` | no | Up to 160 characters. |
| `category_slug` | no | Must be given together with `category_name`. |
| `category_name` | no | See `category_slug`. |
| `retailer_slug` | yes | Lower-case letters, digits and hyphens. |
| `retailer_name` | yes | Must match across all rows for the same slug. |
| `retailer_website_url` | yes | `http` or `https`, no embedded credentials. |
| `product_url` | yes | `http` or `https`, no embedded credentials. |
| `price` | yes | Positive decimal with at most 2 decimal places, e.g. `1299` or `1299.50`. Maximum 10,000,000.00. |
| `currency` | yes | One of `INR`, `USD`, `EUR`, `GBP`. |
| `in_stock` | yes | `true`/`false`, `yes`/`no`, `1`/`0`. |
| `image_url` | no | `http` or `https`. |
| `description` | no | Free text. |
| `specs_json` | no | A JSON object, e.g. `{"ram":"8GB"}`. Arrays are rejected. |
| `gtin` | no | EAN-13, UPC-12, GTIN-8 or GTIN-14 with a correct check digit. Stored as 14 digits. |
| `parent_category_slug` | no | Makes `category_slug` a subcategory of this category. Must be given together with `parent_category_name` and `category_slug`. A link that would create a loop stops the import. |
| `parent_category_name` | no | See `parent_category_slug`. |

Each `product_slug` + `retailer_slug` pair may appear only once in the file.

A product is stored once, so every line that shares a `product_slug` must carry identical product attributes: name, brand, category, description, image and specs. Different values on different lines are rejected rather than silently dropped. Retailers follow the same rule for name and website.

When a product, retailer or category already exists in the database, the file's values replace the stored ones for those fields. Products or offers absent from the file are left untouched.

Unknown column names are reported as warnings and ignored.

## Matching the same product across retailers (GTIN)

When a row has a `gtin` that is already stored on another product, the offer is attached to that product instead of creating a duplicate. The stored product keeps its own name, description and specifications, because they came from another authorised source. Products are never matched by name or any other guess.

The import stops, with nothing written, if:
- one `gtin` appears on two different `product_slug` values in the same file, or
- a `product_slug` is already stored with a different `gtin`.

## Price freshness

Each import or feed sync sets `last_checked_at` on every offer it writes. Offers not refreshed within `OFFER_MAX_AGE_HOURS` (default 72) are hidden from listings, product pages, comparisons and the assistant. The price history stays available. Re-import or re-sync on a schedule to keep prices visible.

## Import runs

Every committed import is recorded in `import_runs`, with the file name, status, row counts and error count. Dry runs record nothing.

## Authorised product feeds

`npm run sync:feeds` downloads authorised CSV feeds over HTTPS and passes every row through the same rules and the same transactional writer as this importer.

1. Copy `server/feeds.config.example.json` to `server/feeds.config.json`. That file is git-ignored.
2. For each feed, map the feed's own column names onto the catalogue columns under `columns`. Give fixed values, such as the retailer for a single-merchant feed, under `constants`.
3. Put any access token in the server environment and refer to it in the URL as `${ENV_VAR_NAME}`. URLs are never printed or stored. Logs show the feed name and host only.
4. Run `npm run sync:feeds` (a dry run), check the output, then run `npm run sync:feeds -- --commit`.
5. Schedule the commit run with cron, more often than `OFFER_MAX_AGE_HOURS`.

Options for each feed:
- `priceFormat: "localised"` accepts `₹1,299.00`, `INR 1299` and `Rs. 1,23,456.50`. Anything else is rejected, never guessed.
- `onInvalidRows`: the default `reject-feed` writes nothing if any row is invalid. `skip-rows` leaves invalid rows out, writes the rest, and records how many were skipped.
- Each feed also has a byte limit (`maxBytes`), a row limit (`maxRows`) and a timeout (`timeoutMs`). Gzip feeds are detected by their content.

Each offer's `source_ref` is `feed:<name>#run<id>:<line>`, which traces the price to the exact run and feed line.

**No feed is configured in this repository.** Add only feeds that a retailer or affiliate network has authorised you to use. Cuelinks does not provide product feeds (see `docs/CUELINKS.md`).

## What a failure looks like

```
Validation failed with 2 error(s). Nothing was written.
error    line 4 price: Use a positive decimal number with at most 2 decimals, e.g. 1299 or 1299.50
error    line 7 product_url: Must be an http or https URL
```

Fix the file and run the dry run again.

## Known limits

- The file must be UTF-8. A byte-order mark is accepted.
- Maximum file size is 5 MB.
- Line numbers are approximate when a quoted field contains a line break.
- The importer does not delete offers or products that are missing from the file. Removing stale data is a separate decision.
- It does not check that URLs are live. That is a separate, rate-limited job, to be designed with your approval.
- The CSV command reads local files only. To fetch from authorised feeds, use `npm run sync:feeds` (above). Cuelinks does not provide product catalogues (see `docs/CUELINKS.md`).

## Tests

The parser and rules are covered by `server/test/csv.test.js` and `server/test/catalogueRules.test.js`. The database write path is not covered by an automated test yet. Verify it on a local database with a small file you control (see `docs/VERIFICATION.md`).
