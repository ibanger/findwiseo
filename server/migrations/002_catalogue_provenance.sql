-- FINDWISEO 002: cross-retailer product matching and import provenance (MySQL 8.0+)
-- Additive only. Adds one nullable column with a unique index, and one new table.
-- No existing row is changed or removed, and no data is inserted.

-- GTIN (barcode number: EAN-13, UPC-12, GTIN-8 or GTIN-14), stored normalised to 14 digits.
-- Lets offers from different retailers attach to the same product only when the barcode matches exactly.
-- NULL for products whose source gives no barcode. A unique index allows any number of NULLs.
ALTER TABLE products
  ADD COLUMN gtin CHAR(14) NULL COMMENT 'GTIN normalised to 14 digits; set only from an authorised source' AFTER brand,
  ADD UNIQUE KEY uq_products_gtin (gtin);

-- One row per committed catalogue import or feed sync, so every price can be traced to the run that wrote it.
-- product_offers.source_ref names the file or feed and the line for each offer.
CREATE TABLE import_runs (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  source_type  ENUM('csv-file','feed') NOT NULL,
  source_name  VARCHAR(255) NOT NULL COMMENT 'File name or feed name. Never a URL, which may contain a token.',
  status       ENUM('running','succeeded','failed','rejected') NOT NULL,
  rows_read    INT UNSIGNED NOT NULL DEFAULT 0,
  rows_written INT UNSIGNED NOT NULL DEFAULT 0,
  rows_skipped INT UNSIGNED NOT NULL DEFAULT 0,
  error_count  INT UNSIGNED NOT NULL DEFAULT 0,
  counts       JSON NULL,
  message      VARCHAR(1000) NULL,
  started_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at  TIMESTAMP NULL,
  KEY idx_import_runs_source_time (source_name, started_at),
  KEY idx_import_runs_status_time (status, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
