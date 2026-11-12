# AI shopping assistant (Google Gemini)

## Status

**Implemented and tested against the documented Gemini API. Not yet run against a live Gemini key,** because none is configured here. Without `GEMINI_API_KEY` the assistant returns 501 and nothing is sent to Google.

## The rule

The assistant answers **only from verified findwiseo database rows**. The model never recalls products, prices, stock, reviews or coupons from its own memory, and its answer is checked before it is shown.

## How a question is answered

1. `POST /api/assistant/query` takes:
   - `question` (3 to 1000 characters)
   - optional `budget`, in paise
   - optional `history`: up to 8 earlier turns, roles `user` and `assistant`
   - optional `contextProductIds`: up to 4 products from the previous answer
2. **Retrieval.**
   - A natural-language full-text match of the whole question against product name, brand and description.
   - Limited to products with a fresh, in-stock offer in INR, and within budget when one is given.
   - Products from the previous answer come first, so follow-ups such as "compare the first two" work.
   - If full-text search finds nothing, a single-keyword search is tried.
3. **No match → no AI call.** The shopper is told plainly that nothing in the catalogue matches. No quota is used.
4. **Daily cap.** One request is reserved in `assistant_usage` (migration 005) before calling Gemini. Above `ASSISTANT_DAILY_LIMIT` (default 200 per UTC day, shared by all server processes) the answer is a 503 "daily limit" message. Each IP is also limited to 6 questions a minute and 50 a day.
5. **Context.** For each product, the model receives:
   - name, brand, category and stored specifications
   - every fresh offer: retailer, price as a decimal string, currency, stock, and when the price was checked
   - a 90-day price-history summary: lowest, highest, and the number of recorded prices
6. **Gemini call.** It sends the system instruction (`server/src/services/assistant/geminiProvider.js`), the conversation history, and a structured JSON response schema: `{ answer, productIds }`.
7. **Checks on the answer:**
   - `productIds` not in the context are dropped.
   - Product cards are built from the database, never from the AI text.
   - **Price check:** every amount written with a currency (₹, Rs, INR, $, £, €, and "k" or "lakh" forms) must equal one of:
     - a price in the context,
     - the difference between two context prices, or
     - the shopper's budget.
   - If any amount fails, the text is withheld. The shopper sees only the verified product cards, with a notice.
8. **Errors.**
   - A Gemini 429 gives "busy, try again in a minute".
   - A timeout, network error or other failure gives a generic 503. It is logged with the status code only.
   - Failures are counted in `assistant_usage.failures`.

## Gemini API facts used (official docs, read 2026-11-11)

| Fact | Source |
|---|---|
| `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=API_KEY` | aistudio.google.com/api-reference/generate-content/generate-content |
| `systemInstruction` (Content), `contents[]` with roles `user` and `model`, `generationConfig.maxOutputTokens`, `responseMimeType: "application/json"`, `responseJsonSchema` | same |
| Response: `candidates[].content.parts[].text`, `finishReason`, `promptFeedback.blockReason`, `usageMetadata` | same |
| `429 RESOURCE_EXHAUSTED` on rate limits: "Wait and retry after a short period" | aistudio.google.com/docs/rate-limits |
| `gemini-3.5-flash-lite`: Stable, free tier | aistudio.google.com/docs/models, /docs/pricing |
| Keys must stay server-side ("run a backend proxy server") | aistudio.google.com/docs/api-key |

The key is placed only in the documented `key` URL parameter of the server's request to Google. The request URL is never logged or returned, and the key never reaches the browser.

## Configuration (server/.env only)

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | none | Required to switch the assistant on. `AI_API_KEY` is still read for older configurations. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Any current Gemini model code. Check aistudio.google.com/docs/models before changing. |
| `ASSISTANT_DAILY_LIMIT` | 200 | Gemini requests per UTC day across all visitors. 0 switches the assistant off. |
| `GEMINI_TIMEOUT_MS` | 20000 | Per-request timeout. |
| `GEMINI_MAX_OUTPUT_TOKENS` | 1024 | Upper bound on answer length. |

## Before going live: decisions for you

- **Free tier data use.** On the unpaid tier, Google uses submitted content and responses to improve its products, and human reviewers may read them (Gemini API terms). The assistant page tells shoppers not to include personal information. The privacy policy draft names Google Gemini as a processor.
- **EEA, Switzerland and UK.** The Gemini API terms say: "You may use only Paid Services when making API Clients available to users in the European Economic Area, Switzerland, or the United Kingdom." The launch market is India. Before serving those regions, move to a paid tier or turn the assistant off for them.
- **Age.** The terms require the API user (you, the developer) to be 18 or over.
- **Free tier rate limits** are not published per model in the docs. Check your project's limits in AI Studio and set `ASSISTANT_DAILY_LIMIT` below the requests-per-day limit. RPD resets at midnight Pacific time, while this cap resets at midnight UTC.
