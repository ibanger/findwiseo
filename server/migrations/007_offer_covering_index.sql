-- FINDWISEO 007: covering index for the best-price aggregation (MySQL 8.0+)
-- Additive only: one index. No row is changed, removed or inserted.
-- The listing price subquery filters offers by currency and freshness and reads product, price, stock and retailer.
-- With every column in the index, MySQL can answer it from the index alone as the catalogue grows.
ALTER TABLE product_offers
  ADD KEY idx_offers_currency_checked_cover (currency, last_checked_at, product_id, price_cents, in_stock, retailer_id);
