// Phase 5: Gemini client, provider and answer checks. No network: Gemini is replaced by a local test double that
// returns the response shape documented at https://aistudio.google.com/api-reference/generate-content.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiClient, GeminiError, GEMINI_BASE_URL } from '../src/services/assistant/geminiClient.js';
import { parseModelJson, historyToContents, catalogueForPrompt, RESPONSE_SCHEMA, SYSTEM_INSTRUCTION, createGeminiProvider } from '../src/services/assistant/geminiProvider.js';
import { findUnverifiedAmounts } from '../src/services/assistantService.js';
import { assistantQuerySchema } from '../src/validation/schemas.js';

const KEY = 'test-only-gemini-key-not-real';

function fakeGemini(reply, { status = 200 } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url: new URL(url), init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(typeof reply === 'function' ? reply() : reply), { status });
  };
  impl.calls = calls;
  return impl;
}

const OK_REPLY = {
  candidates: [{ content: { role: 'model', parts: [{ text: '{"answer":"Kettle A is ₹1,299.00 at Shop One.",' }, { text: '"productIds":[11]}' }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30, totalTokenCount: 150 },
  modelVersion: 'gemini-3.5-flash-lite',
};

test('generateContent is called as documented: v1beta model path, key parameter, systemInstruction and JSON schema', async () => {
  const fetchImpl = fakeGemini(OK_REPLY);
  const client = createGeminiClient({ apiKey: KEY, model: 'gemini-3.5-flash-lite', fetchImpl });
  const result = await client.generate({
    systemInstruction: 'rules',
    contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
    responseJsonSchema: RESPONSE_SCHEMA,
    maxOutputTokens: 256,
  });
  const { url, init, body } = fetchImpl.calls[0];
  assert.equal(`${url.origin}${url.pathname}`, `${GEMINI_BASE_URL}/models/gemini-3.5-flash-lite:generateContent`);
  assert.equal(url.searchParams.get('key'), KEY);
  assert.equal(init.method, 'POST');
  assert.deepEqual(body.systemInstruction, { parts: [{ text: 'rules' }] });
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(body.generationConfig.responseJsonSchema, RESPONSE_SCHEMA);
  assert.equal(body.generationConfig.maxOutputTokens, 256);
  assert.equal(result.text, '{"answer":"Kettle A is ₹1,299.00 at Shop One.","productIds":[11]}', 'parts are joined');
  assert.deepEqual(result.usage, { promptTokens: 120, outputTokens: 30, totalTokens: 150 });
});

test('errors carry the HTTP status, mark 429 and 5xx as retryable, and never contain the key or URL', async () => {
  for (const [status, retryable] of [[429, true], [503, true], [400, false], [403, false]]) {
    const client = createGeminiClient({ apiKey: KEY, model: 'm1x', fetchImpl: fakeGemini({ error: { code: status, message: 'quota', status: 'RESOURCE_EXHAUSTED' } }, { status }) });
    await assert.rejects(client.generate({ contents: [] }), (e) => e instanceof GeminiError && e.status === status && e.retryable === retryable
      && !e.message.includes(KEY) && !e.message.includes('generativelanguage'));
  }
});

test('a slow Gemini response times out cleanly', async () => {
  // A request that never answers. AbortSignal.timeout does not keep Node running by itself (a real request's socket
  // would), so an interval holds the event loop open until the abort fires; otherwise Node 22 ends the test early.
  const fetchImpl = (url, init) => new Promise((_, reject) => {
    const keepAlive = setInterval(() => {}, 1000);
    init.signal.addEventListener('abort', () => { clearInterval(keepAlive); reject(init.signal.reason); });
  });
  const client = createGeminiClient({ apiKey: KEY, model: 'm1x', fetchImpl, timeoutMs: 50 });
  await assert.rejects(client.generate({ contents: [] }), (e) => e.status === 0 && e.retryable && /timed out/.test(e.message));
});

test('a blocked prompt yields no answer text', async () => {
  const provider = createGeminiProvider({ client: createGeminiClient({ apiKey: KEY, model: 'm1x', fetchImpl: fakeGemini({ promptFeedback: { blockReason: 'SAFETY' } }) }) });
  const result = await provider.answer({ question: 'q', context: { currency: 'INR', products: [] } });
  assert.equal(result.text, '');
  assert.deepEqual(result.productIds, []);
});

test('the provider sends history as user/model turns and only catalogue data in the prompt', async () => {
  const fetchImpl = fakeGemini(OK_REPLY);
  const provider = createGeminiProvider({ client: createGeminiClient({ apiKey: KEY, model: 'm1x', fetchImpl }) });
  const context = {
    currency: 'INR',
    budgetCents: 500000,
    products: [{ id: 11, slug: 's', name: 'Kettle A', brand: 'B', category: 'Kitchen', specs: { litres: '1.5' }, imageUrl: 'https://img.invalid/a.jpg',
      offers: [{ retailer: 'Shop One', price: '1299.00', priceCents: 129900, currency: 'INR', inStock: true, priceCheckedAt: '2026-11-11T00:00:00Z' }],
      priceHistory90Days: { currency: 'INR', lowest: '1199.00', highest: '1399.00', recordedPrices: 3, lowestCents: 119900, highestCents: 139900 } }],
  };
  const result = await provider.answer({ question: 'cheapest kettle?', budget: 500000, context, history: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }] });
  assert.equal(result.text, 'Kettle A is ₹1,299.00 at Shop One.');
  assert.deepEqual(result.productIds, [11]);
  const { body } = fetchImpl.calls[0];
  assert.deepEqual(body.contents.map((c) => c.role), ['user', 'model', 'user']);
  const prompt = body.contents[2].parts[0].text;
  assert.ok(prompt.includes('"price":"1299.00"'));
  assert.ok(!prompt.includes('priceCents') && !prompt.includes('img.invalid'), 'internal fields stay out of the prompt');
  assert.ok(SYSTEM_INSTRUCTION.includes('Never mention a product'));
});

test('model JSON is parsed defensively', () => {
  assert.deepEqual(parseModelJson('```json\n{"answer":"x","productIds":[1,"2",3.5,4]}\n```'), { text: 'x', productIds: [1, 4] });
  assert.deepEqual(parseModelJson('not json'), { text: '', productIds: [] });
  assert.deepEqual(historyToContents([{ role: 'assistant', text: 'a' }]), [{ role: 'model', parts: [{ text: 'a' }] }]);
  assert.equal(catalogueForPrompt({ currency: 'INR', budgetCents: null, products: [] }).budget, null);
});

const CONTEXT = {
  currency: 'INR',
  budgetCents: 5000000,
  products: [
    { offers: [{ priceCents: 129900 }, { priceCents: 139900 }], priceHistory90Days: { lowestCents: 119900, highestCents: 149900 } },
  ],
};

test('amounts that match catalogue prices, their differences or the budget pass the price check', () => {
  assert.deepEqual(findUnverifiedAmounts('Shop One has it for ₹1,299.00, Shop Two for Rs. 1399.', CONTEXT), []);
  assert.deepEqual(findUnverifiedAmounts('That is ₹100 cheaper. Lowest in 90 days: 1,199 INR.', CONTEXT), []);
  assert.deepEqual(findUnverifiedAmounts('Within your ₹50k budget.', CONTEXT), []);
  assert.deepEqual(findUnverifiedAmounts('It has 8 hours of battery and 2 speakers.', CONTEXT), [], 'numbers without a currency are not prices');
});

test('rounded, invented or discount amounts fail the price check', () => {
  assert.deepEqual(findUnverifiedAmounts('About ₹1,300.', CONTEXT), ['₹1,300']);
  assert.deepEqual(findUnverifiedAmounts('Save ₹999 today!', CONTEXT), ['₹999']);
  assert.deepEqual(findUnverifiedAmounts('Only $15.99', CONTEXT), ['$15.99']);
});

test('assistant requests accept short histories and previous product ids only', () => {
  const ok = assistantQuerySchema.parse({ question: 'which kettle?', history: [{ role: 'user', text: 'hi' }], contextProductIds: [1, 2] });
  assert.deepEqual(ok.contextProductIds, [1, 2]);
  assert.equal(assistantQuerySchema.safeParse({ question: 'q?x', history: [{ role: 'system', text: 'x' }] }).success, false);
  assert.equal(assistantQuerySchema.safeParse({ question: 'q?x', history: Array(9).fill({ role: 'user', text: 'x' }) }).success, false);
  assert.equal(assistantQuerySchema.safeParse({ question: 'q?x', contextProductIds: [1, 2, 3, 4, 5] }).success, false);
});
