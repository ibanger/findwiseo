import { query } from '../../db/pool.js';

// Daily request cap for the AI assistant, shared by every server process through MySQL (migration 005).
// A request is reserved before the provider is called; the UPDATE only succeeds while today's count is below the
// limit, so concurrent requests can never overshoot it. Days are UTC dates (sessions run in UTC).

export async function reserveAssistantRequest(limit, run = query) {
  if (limit <= 0) return false;
  await run('INSERT IGNORE INTO assistant_usage (usage_date) VALUES (CURDATE())');
  const result = await run('UPDATE assistant_usage SET requests = requests + 1 WHERE usage_date = CURDATE() AND requests < ?', [limit]);
  return Number(result.affectedRows) === 1;
}

export async function recordAssistantUsage({ failed = false, promptTokens = 0, outputTokens = 0 } = {}, run = query) {
  await run(
    `UPDATE assistant_usage
     SET failures = failures + ?, prompt_tokens = prompt_tokens + ?, output_tokens = output_tokens + ?
     WHERE usage_date = CURDATE()`,
    [failed ? 1 : 0, Number(promptTokens) || 0, Number(outputTokens) || 0],
  );
}

export async function assistantUsageToday(run = query) {
  const rows = await run('SELECT requests, failures, prompt_tokens, output_tokens FROM assistant_usage WHERE usage_date = CURDATE()');
  const r = rows[0] || { requests: 0, failures: 0, prompt_tokens: 0, output_tokens: 0 };
  return { requests: Number(r.requests), failures: Number(r.failures), promptTokens: Number(r.prompt_tokens), outputTokens: Number(r.output_tokens) };
}
