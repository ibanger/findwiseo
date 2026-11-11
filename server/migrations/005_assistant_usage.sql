-- FINDWISEO 005: AI assistant usage accounting (MySQL 8.0+)
-- Additive only: one new table. No existing row is changed or removed, and no data is inserted.

-- One row per UTC day. requests is reserved before each Gemini call, so a daily cap holds across server processes.
-- Token counts come from the provider's usageMetadata. No question text or answer is stored.
CREATE TABLE assistant_usage (
  usage_date    DATE PRIMARY KEY,
  requests      INT UNSIGNED NOT NULL DEFAULT 0,
  failures      INT UNSIGNED NOT NULL DEFAULT 0,
  prompt_tokens BIGINT UNSIGNED NOT NULL DEFAULT 0,
  output_tokens BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
