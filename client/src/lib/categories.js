// Turns the flat category list from /api/categories into an ordered list with depth, for indented menus,
// and finds a category's ancestors and children. Categories whose parent is missing are treated as top level.
export function flattenCategoryTree(categories) {
  const byParent = new Map();
  const ids = new Set(categories.map((c) => c.id));
  for (const c of categories) {
    const parent = c.parentId !== null && ids.has(c.parentId) ? c.parentId : null;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(c);
  }
  const out = [];
  const seen = new Set();
  const walk = (parent, depth) => {
    for (const c of (byParent.get(parent) || []).sort((a, b) => a.name.localeCompare(b.name))) {
      if (seen.has(c.id)) continue; // guards against a loop in bad data
      seen.add(c.id);
      out.push({ ...c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function categoryAncestors(categories, slug) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const current = categories.find((c) => c.slug === slug);
  const chain = [];
  let cursor = current && current.parentId !== null ? byId.get(current.parentId) : null;
  while (cursor && chain.length < 20 && !chain.includes(cursor)) {
    chain.unshift(cursor);
    cursor = cursor.parentId !== null ? byId.get(cursor.parentId) : null;
  }
  return chain;
}

export function categoryChildren(categories, slug) {
  const current = categories.find((c) => c.slug === slug);
  const parentId = current ? current.id : null;
  return categories.filter((c) => c.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name));
}
