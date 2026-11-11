import { env } from '../config/env.js';
import { MARKETS } from '../config/markets.js';
import { SUPPORTED_CURRENCIES } from '../config/currencies.js';
import { latestRates } from '../services/rates/ecbRates.js';
import { searchProducts, getProductBySlug, getProductsForComparison, getPriceHistory, listCategories, listBrands, suggestProducts, listRetailers } from '../services/productService.js';

export async function search(req, res) {
  res.json(await searchProducts(req.query));
}

export async function getBySlug(req, res) {
  res.json({ product: await getProductBySlug(req.params.slug, { country: req.query.country }) });
}

export async function compare(req, res) {
  res.json({ products: await getProductsForComparison(req.query.ids, { country: req.query.country }) });
}

export async function priceHistory(req, res) {
  // req.query.days has already been validated and defaulted by priceHistoryQuery.
  res.json(await getPriceHistory(req.params.slug, req.query.days));
}

export async function categories(req, res) {
  res.json({ categories: await listCategories() });
}

export async function brands(req, res) {
  res.json({ brands: await listBrands() });
}

export async function suggest(req, res) {
  res.json({ suggestions: await suggestProducts(req.query.q) });
}

export async function retailers(req, res) {
  res.json({ retailers: await listRetailers() });
}

export async function markets(req, res) {
  res.json({
    defaultCountry: env.market.country,
    markets: Object.entries(MARKETS).map(([code, m]) => ({ code, name: m.name, currency: m.currency })),
  });
}

export async function rates(req, res) {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ rates: await latestRates(SUPPORTED_CURRENCIES) });
}
