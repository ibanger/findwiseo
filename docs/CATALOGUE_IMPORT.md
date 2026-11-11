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

Each `product_slug` + `retailer_slug` pair may appear only once in the file.

A product is stored once, so every line that shares a `product_slug` must carry identical product attributes: name, brand, category, description, image and specs. Different values on different lines are rejected rather than silently dropped. Retailers follow the same rule for name and website.

When a product, retailer or category already exists in the database, the file's values replace the stored ones for those fields. Products or offers absent from the file are left untouched.

Unknown column names are reported as warnings and ignored.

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
- It does not fetch prices from any source. Cuelinks does not provide product catalogues (see `docs/CUELINKS.md`).

## Tests

The parser and rules are covered by `server/test/csv.test.js` and `server/test/catalogueRules.test.js`. The database write path is not covered by an automated test yet. Verify it on a local database with a small file you control (see `docs/VERIFICATION.md`).
