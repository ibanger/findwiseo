import { searchProducts, getProductBySlug, getProductsForComparison, getPriceHistory, listCategories, listBrands, suggestProducts, listRetailers } from '../services/productService.js';

export async function search(req, res) {
  res.json(await searchProducts(req.query));
}

export async function getBySlug(req, res) {
  res.json({ product: await getProductBySlug(req.params.slug) });
}

export async function compare(req, res) {
  res.json({ products: await getProductsForComparison(req.query.ids) });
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
