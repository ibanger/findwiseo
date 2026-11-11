-- FINDWISEO 003: affiliate link tracking, campaigns, transactions and synced coupons (MySQL 8.0+)
-- Additive only. Adds nullable columns, indexes and new tables. No existing row is changed or removed,
-- and no data is inserted. Field meanings follow the Cuelinks Publisher API v3 (developers.cuelinks.com).

-- How each outbound click was resolved. sub_id is the value sent to the network (subid on link conversion),
-- which the network returns on transactions as sub_id / aff_sub, so a sale can be matched to its click.
ALTER TABLE affiliate_clicks
  ADD COLUMN network VARCHAR(40) NULL COMMENT 'Affiliate network that produced the link, NULL for a plain retailer URL',
  ADD COLUMN affiliated TINYINT(1) NULL COMMENT 'Network reported an active campaign the account can use',
  ADD COLUMN network_campaign_id BIGINT UNSIGNED NULL,
  ADD COLUMN sub_id VARCHAR(64) NULL,
  ADD KEY idx_clicks_sub_id (sub_id);

-- Campaigns (merchant programmes) as reported by the network. Synced, never edited by hand.
CREATE TABLE affiliate_campaigns (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  network             VARCHAR(40) NOT NULL,
  external_id         BIGINT UNSIGNED NOT NULL,
  name                VARCHAR(255) NOT NULL,
  domain              VARCHAR(255) NULL,
  url                 VARCHAR(1000) NULL,
  campaign_type       VARCHAR(40) NULL,
  access_status       VARCHAR(20) NULL,
  payout_type         VARCHAR(40) NULL,
  payout              VARCHAR(40) NULL,
  payout_currency     CHAR(3) NULL,
  deeplink_allowed    TINYINT(1) NULL,
  sub_ids_allowed     TINYINT(1) NULL,
  cookie_duration     VARCHAR(40) NULL,
  retailer_id         INT UNSIGNED NULL,
  network_updated_at  TIMESTAMP NULL,
  synced_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_campaigns_network_external (network, external_id),
  KEY idx_campaigns_domain (domain),
  CONSTRAINT fk_campaigns_retailer FOREIGN KEY (retailer_id) REFERENCES retailers (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Transactions (sales or leads) reported by the network, through the API or a postback. Money in minor units.
CREATE TABLE affiliate_transactions (
  id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  network             VARCHAR(40) NOT NULL,
  external_id         BIGINT UNSIGNED NOT NULL,
  network_campaign_id BIGINT UNSIGNED NULL,
  campaign_name       VARCHAR(255) NULL,
  campaign_type       VARCHAR(40) NULL,
  status              VARCHAR(20) NOT NULL,
  sale_amount_cents   BIGINT NULL,
  commission_cents    BIGINT NULL,
  currency            CHAR(3) NULL,
  transaction_date    DATE NULL,
  sub_id              VARCHAR(255) NULL,
  click_id            BIGINT UNSIGNED NULL COMMENT 'Matched from sub_id when it names a recorded click',
  received_via        ENUM('api','postback') NOT NULL,
  network_created_at  TIMESTAMP NULL,
  network_updated_at  TIMESTAMP NULL,
  synced_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_transactions_network_external (network, external_id),
  KEY idx_transactions_click (click_id),
  KEY idx_transactions_status_date (status, transaction_date),
  CONSTRAINT fk_transactions_click FOREIGN KEY (click_id) REFERENCES affiliate_clicks (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Small key/value store for sync cursors, for example the last transaction updated_at already received.
CREATE TABLE integration_state (
  name       VARCHAR(100) PRIMARY KEY,
  value      VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Coupons and deals synced from a network keep their origin, so a later sync updates them in place
-- and deactivates the ones the network no longer lists. Existing coupons keep source NULL.
ALTER TABLE coupons
  ADD COLUMN source VARCHAR(40) NULL,
  ADD COLUMN external_id VARCHAR(64) NULL,
  ADD COLUMN offer_type VARCHAR(20) NULL,
  ADD COLUMN tracking_url VARCHAR(1000) NULL COMMENT 'Affiliate link supplied by the network for this offer',
  ADD COLUMN last_synced_at TIMESTAMP NULL,
  ADD UNIQUE KEY uq_coupons_source_external (source, external_id);
