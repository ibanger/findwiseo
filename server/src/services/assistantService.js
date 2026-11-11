import { notImplemented } from '../utils/httpError.js';
import { searchProducts, getProductBySlug } from './productService.js';
import { pickSearchTerm } from './assistantTerms.js';

export { pickSearchTerm };

// AI shopping assistant architecture.
//
// Rule: the assistant answers only from verified database rows. Retrieval happens here, and the provider receives
// that context and nothing else. A provider must never be asked to recall products, prices, reviews or coupons.
//
// Provider contract (implemented in a later phase, not connected now):
//   { name: string, isConfigured(): boolean, answer({ question, budget, context }): Promise<{ text, productIds }> }
//
// Until a provider is registered, answerShoppingQuestion() throws 501 and no AI call is made.

let provider = null;

export function registerAssistantProvider(next) {
  provider = next;
}

export function isAssistantConfigured() {
  return Boolean(provider && provider.isConfigured());
}

export async function buildGroundedContext({ question, budget }) {
  const searchTerm = pickSearchTerm(question);
  if (!searchTerm) {
    return { searchTerm: null, budgetCents: budget ?? null, products: [] };
  }

  const found = await searchProducts({
    q: searchTerm,
    sort: 'price_asc',
    page: 1,
    pageSize: 10,
    maxPrice: budget,
  });

  // Load full details, including offers, so every fact comes from the database.
  const products = [];
  for (const item of found.items) {
    products.push(await getProductBySlug(item.slug));
  }

  return { searchTerm, budgetCents: budget ?? null, products };
}

export async function answerShoppingQuestion({ question, budget }) {
  if (!isAssistantConfigured()) {
    throw notImplemented('The AI shopping assistant is not connected yet');
  }
  const context = await buildGroundedContext({ question, budget });
  return provider.answer({ question, budget, context });
}
