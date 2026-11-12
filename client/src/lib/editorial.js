// Editorial collections for the homepage: "Curated collections" and "Seasonal edits".
//
// Each entry is chosen by the findwiseo editorial team. It holds only the title, a short introduction and a
// catalogue query. The products shown are always REAL catalogue products returned by /api/products/search for
// that query, with their real prices and retailer images. Nothing here may name a product, price or discount.
// A collection whose query returns no products is not shown, so an empty list simply hides the section.
//
// Entry shape:
//   {
//     id: 'home-office',                       // unique, lowercase
//     kind: 'collection' | 'seasonal',
//     title: 'The home office, considered',
//     dek: 'One sentence that introduces the edit.',
//     query: { category: 'category-slug', brand: 'Brand name', q: 'search words' }, // any of these
//     from: '2026-12-01', until: '2027-01-15',  // optional, inclusive dates (seasonal edits)
//   }
export const EDITORIAL_COLLECTIONS = [];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const QUERY_KEYS = ['category', 'brand', 'q'];

// Returns the well-formed entries of one kind that are live on `today` (a Date). Malformed entries are dropped.
export function activeCollections(list, kind, today = new Date()) {
  const day = today.toISOString().slice(0, 10);
  return (Array.isArray(list) ? list : []).filter((c) => {
    if (!c || c.kind !== kind || typeof c.id !== 'string' || typeof c.title !== 'string') return false;
    const query = c.query && typeof c.query === 'object' ? c.query : {};
    if (!QUERY_KEYS.some((k) => typeof query[k] === 'string' && query[k].trim())) return false;
    if (c.from !== undefined && (!DATE.test(c.from) || day < c.from)) return false;
    if (c.until !== undefined && (!DATE.test(c.until) || day > c.until)) return false;
    return true;
  });
}

// Only the supported search parameters are passed on to the API.
export function collectionQuery(collection) {
  const out = {};
  for (const k of QUERY_KEYS) if (typeof collection.query?.[k] === 'string' && collection.query[k].trim()) out[k] = collection.query[k].trim();
  return out;
}
