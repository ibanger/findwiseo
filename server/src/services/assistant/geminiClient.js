// Google Gemini API client (generateContent). Built from the official reference, read 2026-11-11:
//   https://aistudio.google.com/api-reference/generate-content/generate-content
//   POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=API_KEY
//   body: systemInstruction (Content), contents[] (role "user" | "model", parts[].text), generationConfig
//         (maxOutputTokens, responseMimeType "application/json", responseJsonSchema)
//   response: candidates[].content.parts[].text, candidates[].finishReason, promptFeedback.blockReason,
//             usageMetadata.promptTokenCount / candidatesTokenCount / totalTokenCount
//   429 RESOURCE_EXHAUSTED when a rate limit is hit ("Wait and retry after a short period").
//
// The API key is placed only in the request URL's key parameter, as documented. The URL is never logged, stored
// or included in an error message.

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export class GeminiError extends Error {
  constructor(status, message, { retryable = false } = {}) {
    super(message);
    this.name = 'GeminiError';
    this.status = status;
    this.retryable = retryable;
  }
}

export function createGeminiClient({ apiKey, model, timeoutMs = 20_000, fetchImpl = fetch, baseUrl = GEMINI_BASE_URL }) {
  if (!apiKey) throw new Error('Gemini API key is not configured');
  if (!model) throw new Error('Gemini model is not configured');
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  async function generate({ systemInstruction, contents, responseJsonSchema, maxOutputTokens }) {
    const body = {
      contents,
      generationConfig: {
        maxOutputTokens,
        ...(responseJsonSchema ? { responseMimeType: 'application/json', responseJsonSchema } : {}),
      },
    };
    if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };

    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new GeminiError(0, timedOut ? `Gemini timed out after ${timeoutMs} ms` : 'Gemini could not be reached', { retryable: true });
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      // The error body format is not documented; read a message defensively and never echo the request.
      const message = payload?.error?.message || payload?.error?.status || `HTTP ${response.status}`;
      throw new GeminiError(response.status, `Gemini ${response.status}: ${String(message).slice(0, 300)}`, {
        retryable: response.status === 429 || response.status >= 500,
      });
    }

    const blockReason = payload?.promptFeedback?.blockReason || null;
    const candidate = Array.isArray(payload?.candidates) ? payload.candidates[0] : null;
    const text = candidate?.content?.parts?.map((p) => (typeof p.text === 'string' ? p.text : '')).join('') ?? '';
    const usage = payload?.usageMetadata || {};
    return {
      text,
      finishReason: candidate?.finishReason || null,
      blockReason,
      usage: {
        promptTokens: Number(usage.promptTokenCount || 0),
        outputTokens: Number(usage.candidatesTokenCount || 0),
        totalTokens: Number(usage.totalTokenCount || 0),
      },
      modelVersion: payload?.modelVersion || null,
    };
  }

  return { generate, model };
}
