-- FINDWISEO 004: full-text product search and offer lookup index (MySQL 8.0+)
-- Additive only: two indexes. No row is changed, removed or inserted.
-- Adding the first FULLTEXT index rebuilds the products table once; on a large table run it in a quiet period.

-- Relevance-ranked search over name, brand and description (MATCH ... AGAINST in boolean mode).
ALTER TABLE products ADD FULLTEXT INDEX ft_products_search (name, brand, description);

-- Best-price and offer lookups filter by product, currency and freshness together.
ALTER TABLE product_offers ADD KEY idx_offers_product_currency_checked (product_id, currency, last_checked_at);
