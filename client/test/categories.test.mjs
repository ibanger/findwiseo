import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flattenCategoryTree, categoryAncestors, categoryChildren } from '../src/lib/categories.js';

const cats = [
  { id: 1, slug: 'electronics', name: 'Electronics', parentId: null },
  { id: 2, slug: 'audio', name: 'Audio', parentId: 1 },
  { id: 3, slug: 'headphones', name: 'Headphones', parentId: 2 },
  { id: 4, slug: 'kitchen', name: 'Kitchen', parentId: null },
  { id: 5, slug: 'orphan', name: 'Orphan', parentId: 99 },
];

test('categories flatten into a depth-ordered tree, with orphans at the top level', () => {
  assert.deepEqual(flattenCategoryTree(cats).map((c) => `${c.depth}:${c.slug}`), ['0:electronics', '1:audio', '2:headphones', '0:kitchen', '0:orphan']);
});

test('ancestors and children are found by slug', () => {
  assert.deepEqual(categoryAncestors(cats, 'headphones').map((c) => c.slug), ['electronics', 'audio']);
  assert.deepEqual(categoryChildren(cats, 'electronics').map((c) => c.slug), ['audio']);
  assert.deepEqual(categoryChildren(cats, undefined).map((c) => c.slug), ['electronics', 'kitchen']);
});

test('a loop in category data cannot hang the menu', () => {
  const loop = [{ id: 1, slug: 'a', name: 'A', parentId: 2 }, { id: 2, slug: 'b', name: 'B', parentId: 1 }];
  assert.deepEqual(flattenCategoryTree(loop), []);
  assert.ok(categoryAncestors(loop, 'a').length <= 2);
});
