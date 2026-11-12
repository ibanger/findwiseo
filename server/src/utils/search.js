// Builds MySQL FULLTEXT boolean-mode queries from shopper input. Pure, so it is unit tested without a database.
//
// Behaviour of InnoDB FULLTEXT that this relies on (checked against MySQL 8.4.13):
// - Words shorter than innodb_ft_min_token_size (default 3) are not indexed.
// - A REQUIRED word (+word) that is a stopword makes the whole query match nothing, so stopwords are left out.
// - Matching is accent- and case-insensitive with utf8mb4_unicode_ci ("cafe" finds "Café").
// Every remaining word is required (+word*), so "kettle steel" means kettle AND steel, with prefix matching.

export const FT_MIN_TOKEN = 3;

// InnoDB's default stopword list (information_schema.INNODB_FT_DEFAULT_STOPWORD).
export const INNODB_DEFAULT_STOPWORDS = new Set([
  'a', 'about', 'an', 'are', 'as', 'at', 'be', 'by', 'com', 'de', 'en', 'for', 'from', 'how', 'i', 'in', 'is', 'it',
  'la', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'what', 'when', 'where', 'who', 'will', 'with', 'und', 'www',
]);

// Splits text into lowercase letter/digit words. Boolean operators (+ - < > ( ) ~ * " @) can never get through.
export function searchTokens(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// Returns the boolean-mode query, or null when no word can use the index (the caller then falls back to LIKE).
export function buildFulltextQuery(text, { maxTokens = 8 } = {}) {
  const tokens = [...new Set(searchTokens(text))]
    .filter((t) => t.length >= FT_MIN_TOKEN && !INNODB_DEFAULT_STOPWORDS.has(t))
    .slice(0, maxTokens);
  return tokens.length ? tokens.map((t) => `+${t}*`).join(' ') : null;
}
