import { HttpError, notImplemented } from '../utils/httpError.js';
import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { searchProducts, getProductBySlug, getPriceHistory, BEST_OFFER_JOIN, bestOfferParams } from './productService.js';
import { pickSearchTerm } from './assistantTerms.js';
import { reserveAssistantRequest, recordAssistantUsage } from './assistant/usage.js';

export { pickSearchTerm };

// AI shopping assistant.
//
// Rule: the assistant answers only from verified database rows. Retrieval happens here, and the provider receives
// that context and nothing else. A provider is never asked to recall products, prices, reviews or coupons, and its
// answer is checked before it is shown:
//   - only products that were in the context can be returned;
//   - every money amount in the text must equal a price that is in the context (see findUnverifiedAmounts);
//     otherwise the text is withheld and only the verified product cards are shown.
//
// Provider contract:
//   { name, isConfigured(), answer({ question, budget, context, history }) -> Promise<{ text, productIds, usage? }> }

const MAX_CONTEXT_PRODUCTS = 8;
const MAX_CARDS = 4;

let provider = null;

export function registerAssistantProvider(next) {
  provider = next;
}

export function isAssistantConfigured() {
  return Boolean(provider && provider.isConfigured() && env.ai.dailyRequestLimit > 0);
}

export function assistantStatus() {
  return {
    configured: isAssistantConfigured(),
    provider: provider && provider.isConfigured() ? provider.name : null,
    model: provider && provider.isConfigured() ? provider.model || null : null,
  };
}

// ---------- Retrieval ----------

// Natural-language full-text match on the whole question (any word may match, best matches first), limited to
// products with a fresh in-stock offer within budget. Falls back to the single-keyword search when nothing matches.
async function retrieveProducts(question, budget) {
  const currency = env.market.currency;
  const params = [...bestOfferParams(currency), question];
  let budgetSql = '';
  if (budget) {
    budgetSql = 'AND best.best_price_cents <= ?';
    params.push(budget);
  }
  const rows = await query(
    `SELECT p.slug
     FROM products p
     ${BEST_OFFER_JOIN}
     WHERE MATCH(p.name, p.brand, p.description) AGAINST (? IN NATURAL LANGUAGE MODE)
       AND best.best_price_cents IS NOT NULL ${budgetSql}
     ORDER BY MATCH(p.name, p.brand, p.description) AGAINST (? IN NATURAL LANGUAGE MODE) DESC, best.best_price_cents ASC
     LIMIT ?`,
    [...params, question, MAX_CONTEXT_PRODUCTS],
  );
  if (rows.length) return rows.map((r) => r.slug);

  const term = pickSearchTerm(question);
  if (!term) return [];
  const found = await searchProducts({ q: term, sort: 'price_asc', page: 1, pageSize: MAX_CONTEXT_PRODUCTS, maxPrice: budget, inStock: true });
  return found.items.map((i) => i.slug);
}

const major = (minor) => (minor / 100).toFixed(2);

// Everything the provider may use about one product. Prices are major-unit strings with their currency code.
async function productContext(slug) {
  const product = await getProductBySlug(slug);
  const history = await getPriceHistory(slug, 90);
  const inMarket = history.points.filter((p) => p.currency === env.market.currency).map((p) => p.priceCents);
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    category: product.category?.name || null,
    specs: product.specs || {},
    offers: product.offers.map((o) => ({
      retailer: o.retailer.name,
      price: major(o.priceCents),
      priceCents: o.priceCents,
      currency: o.currency,
      inStock: o.inStock,
      priceCheckedAt: o.lastCheckedAt,
    })),
    priceHistory90Days: inMarket.length
      ? { currency: env.market.currency, lowest: major(Math.min(...inMarket)), highest: major(Math.max(...inMarket)), recordedPrices: inMarket.length,
        lowestCents: Math.min(...inMarket), highestCents: Math.max(...inMarket) }
      : null,
    imageUrl: product.imageUrl,
  };
}

export async function buildGroundedContext({ question, budget, contextProductIds = [] }) {
  const slugs = [];
  // Products from the previous answer come first, so follow-ups ("compare the first two") refer to them.
  if (contextProductIds.length) {
    const rows = await query(`SELECT id, slug FROM products WHERE id IN (${contextProductIds.map(() => '?').join(',')})`, contextProductIds);
    const slugById = new Map(rows.map((r) => [Number(r.id), r.slug]));
    for (const id of contextProductIds) if (slugById.has(id)) slugs.push(slugById.get(id));
  }
  for (const slug of await retrieveProducts(question, budget)) {
    if (!slugs.includes(slug)) slugs.push(slug);
  }
  const products = [];
  for (const slug of slugs.slice(0, MAX_CONTEXT_PRODUCTS)) {
    products.push(await productContext(slug));
  }
  return { currency: env.market.currency, budgetCents: budget ?? null, products };
}

// ---------- Answer checks ----------

const CURRENCY_MARK = '(?:₹|rs\\.?|inr|rupees?|\\$|usd|£|gbp|€|eur)';
const AMOUNT = '(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)\\s*(k|lakh|lakhs|lac)?';
const BEFORE = new RegExp(`${CURRENCY_MARK}\\s*${AMOUNT}`, 'gi');
const AFTER = new RegExp(`${AMOUNT}\\s*(?:inr|rupees?|usd|gbp|eur)\\b`, 'gi');

function toMinor(amount, multiplier) {
  const n = Number(amount.replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const factor = !multiplier ? 1 : multiplier.toLowerCase() === 'k' ? 1000 : 100000;
  return Math.round(n * factor * 100);
}

// Every amount written with a currency must be a price from the context, a difference between two context prices,
// or the shopper's own budget. Returns the amounts that are not; an empty list means the text passes.
export function findUnverifiedAmounts(text, context) {
  const allowed = new Set();
  const prices = [];
  for (const p of context.products) {
    for (const o of p.offers) prices.push(o.priceCents);
    if (p.priceHistory90Days) prices.push(p.priceHistory90Days.lowestCents, p.priceHistory90Days.highestCents);
  }
  prices.forEach((c) => allowed.add(c));
  for (let i = 0; i < prices.length; i += 1) {
    for (let j = 0; j < prices.length; j += 1) if (prices[i] > prices[j]) allowed.add(prices[i] - prices[j]);
  }
  if (context.budgetCents) allowed.add(context.budgetCents);

  const unverified = [];
  for (const re of [BEFORE, AFTER]) {
    for (const match of String(text).matchAll(re)) {
      const minor = toMinor(match[1], match[2]);
      if (minor === null || !allowed.has(minor)) unverified.push(match[0].trim());
    }
  }
  return unverified;
}

function productCard(p) {
  const best = p.offers.find((o) => o.inStock && o.currency === env.market.currency) || null;
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    imageUrl: p.imageUrl,
    bestOffer: best ? { priceCents: best.priceCents, currency: best.currency, retailer: best.retailer, priceCheckedAt: best.priceCheckedAt } : null,
    offerCount: p.offers.length,
  };
}

// ---------- Main entry ----------

export async function answerShoppingQuestion({ question, budget, history = [], contextProductIds = [] }) {
  if (!isAssistantConfigured()) {
    throw notImplemented('The AI shopping assistant is not connected yet');
  }
  const context = await buildGroundedContext({ question, budget, contextProductIds });

  // Nothing to ground an answer in: say so plainly, without spending a provider request.
  if (!context.products.length) {
    return {
      text: budget
        ? 'No products in the findwiseo catalogue currently match this question within your budget. Try different words or a higher budget.'
        : 'No products in the findwiseo catalogue currently match this question. Try different words, or browse by category.',
      products: [],
      verified: true,
      grounded: false,
    };
  }

  if (!(await reserveAssistantRequest(env.ai.dailyRequestLimit))) {
    throw new HttpError(503, 'The assistant has reached its daily limit. Please try again tomorrow.');
  }

  let result;
  try {
    result = await provider.answer({ question, budget, context, history });
  } catch (error) {
    await recordAssistantUsage({ failed: true });
    console.error(`Assistant provider failed (${provider.name}):`, error.message);
    if (error.status === 429) throw new HttpError(503, 'The assistant is busy right now. Please try again in a minute.');
    throw new HttpError(503, 'The assistant could not answer right now. Please try again later.');
  }
  await recordAssistantUsage({ promptTokens: result.usage?.promptTokens, outputTokens: result.usage?.outputTokens });

  const byId = new Map(context.products.map((p) => [p.id, p]));
  const ids = [...new Set((Array.isArray(result.productIds) ? result.productIds : []).map(Number))].filter((id) => byId.has(id));
  const cards = (ids.length ? ids : context.products.map((p) => p.id)).slice(0, MAX_CARDS).map((id) => productCard(byId.get(id)));

  const text = typeof result.text === 'string' ? result.text.trim() : '';
  const unverified = findUnverifiedAmounts(text, context);
  if (!text || unverified.length) {
    if (unverified.length) console.warn(`Assistant answer withheld: ${unverified.length} unverified amount(s)`);
    return {
      text: 'I could not verify every figure in my answer, so I am not showing it. These are the matching products from the findwiseo catalogue, with their current verified prices.',
      products: cards,
      verified: false,
      grounded: true,
    };
  }
  return { text, products: cards, verified: true, grounded: true };
}
