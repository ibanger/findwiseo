# AI shopping assistant: architecture and status

## Status

**No AI provider is connected.** No paid API is called and no key is required. `GET /api/assistant/status` reports `configured: false`, and `POST /api/assistant/query` returns **501 "not connected yet"**.

## Rule

The assistant answers only from verified database rows. The model never recalls products, prices, stock, reviews or coupons from its own memory.

## How a question is handled

1. `POST /api/assistant/query` is validated (question 3 to 1000 characters, optional budget in paise).
2. If no provider is registered, the request stops with 501. Nothing else happens.
3. Otherwise, `buildGroundedContext()` picks one search term from the question (`services/assistantTerms.js`), searches products in the database, loads the full offers for each result, and builds a context object.
4. The provider receives `{ question, budget, context }` and nothing else.

The search-term rule is deliberately simple: the longest word that is not a stopword. It is a first version. Better retrieval (full-text search or synonyms) should be designed with real catalogue data, not guessed now.

## Provider contract

```js
registerAssistantProvider({
  name: 'provider-name',
  isConfigured() { return true; },
  async answer({ question, budget, context }) {
    // Must answer only from context.products.
    // Must say so when context.products is empty.
    // Must not state a price, stock level, review or discount that is not in context.
    return { text: '...', productIds: [1, 2] };
  },
});
```

The provider should be registered from `server/src/index.js` only once its credentials are configured.

## Before connecting a provider

- Choose the provider and model, and confirm the data policy: which product fields may be sent.
- Set a monthly spending cap and an alert threshold.
- Agree on test questions with known correct answers, using real data only.
- Cost is not estimated here. It depends on the chosen model, the number of questions, and the size of each context. Ask for a quote once those are chosen.
