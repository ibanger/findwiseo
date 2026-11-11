// Pure helper with no database dependency, so it can be unit tested directly.
const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'under', 'best', 'which', 'what', 'that', 'this', 'from',
  'have', 'need', 'want', 'show', 'find', 'some', 'good', 'should', 'would', 'could', 'buy',
]);

// Picks one search term from the question: the longest meaningful word. A simple, predictable rule.
export function pickSearchTerm(question) {
  const tokens = String(question).toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  const candidates = tokens.filter((t) => !STOPWORDS.has(t));
  candidates.sort((a, b) => b.length - a.length);
  return candidates[0] ?? null;
}
