import { withTransaction } from '../db/pool.js';

// Writes validated catalogue rows in one transaction. Either every row is stored or none is.
// Only values from the authorised file are written. Price history gets a row only when a price is new or has changed.
export async function writeCatalogueRows(rows, { sourceFile }) {
  const counts = {
    categoriesCreated: 0,
    retailersCreated: 0,
    productsCreated: 0,
    productsUpdated: 0,
    productsMatchedByGtin: 0,
    offersCreated: 0,
    offersUpdated: 0,
    priceHistoryRows: 0,
  };

  return withTransaction(async (tx) => {
    const categoryIds = new Map();
    const retailerIds = new Map();

    // Creates or renames a category and returns its id. Parent links are set separately, below.
    const upsertCategory = async (slug, name) => {
      if (categoryIds.has(slug)) return categoryIds.get(slug);
      const existing = await tx.query('SELECT id FROM categories WHERE slug = ? LIMIT 1', [slug]);
      if (existing[0]) {
        await tx.query('UPDATE categories SET name = ? WHERE id = ?', [name, existing[0].id]);
        categoryIds.set(slug, existing[0].id);
      } else {
        const inserted = await tx.query('INSERT INTO categories (slug, name) VALUES (?, ?)', [slug, name]);
        categoryIds.set(slug, inserted.insertId);
        counts.categoriesCreated += 1;
      }
      return categoryIds.get(slug);
    };
    const parentLinked = new Set();

    for (const row of rows) {
      if (row.parentCategorySlug && !parentLinked.has(row.categorySlug)) {
        const parentId = await upsertCategory(row.parentCategorySlug, row.parentCategoryName);
        const childId = await upsertCategory(row.categorySlug, row.categoryName);
        // Refuse a link that would make a loop (the parent already sits below this category).
        let cursor = parentId;
        for (let depth = 0; cursor && depth < 50; depth += 1) {
          if (Number(cursor) === Number(childId)) {
            throw new Error(`Line ${row.line}: making "${row.parentCategorySlug}" the parent of "${row.categorySlug}" would create a category loop`);
          }
          const up = await tx.query('SELECT parent_id FROM categories WHERE id = ?', [cursor]);
          cursor = up[0] ? up[0].parent_id : null;
        }
        await tx.query('UPDATE categories SET parent_id = ? WHERE id = ?', [parentId, childId]);
        parentLinked.add(row.categorySlug);
      } else if (row.categorySlug) {
        await upsertCategory(row.categorySlug, row.categoryName);
      }

      if (!retailerIds.has(row.retailerSlug)) {
        const existing = await tx.query('SELECT id FROM retailers WHERE slug = ? LIMIT 1', [row.retailerSlug]);
        if (existing[0]) {
          await tx.query('UPDATE retailers SET name = ?, website_url = ? WHERE id = ?', [row.retailerName, row.retailerWebsiteUrl, existing[0].id]);
          retailerIds.set(row.retailerSlug, existing[0].id);
        } else {
          const inserted = await tx.query(
            'INSERT INTO retailers (slug, name, website_url, is_active) VALUES (?, ?, ?, 1)',
            [row.retailerSlug, row.retailerName, row.retailerWebsiteUrl],
          );
          retailerIds.set(row.retailerSlug, inserted.insertId);
          counts.retailersCreated += 1;
        }
      }
    }

    // Products are handled per row, so each product is written once per line in the file.
    const productIds = new Map();
    for (const row of rows) {
      if (productIds.has(row.productSlug)) continue;
      const categoryId = row.categorySlug ? categoryIds.get(row.categorySlug) : null;
      const specsJson = row.specs ? JSON.stringify(row.specs) : null;
      const gtin = row.gtin ?? null;
      const existing = await tx.query('SELECT id, gtin FROM products WHERE slug = ? LIMIT 1', [row.productSlug]);
      const byGtin = gtin ? await tx.query('SELECT id, slug FROM products WHERE gtin = ? LIMIT 1', [gtin]) : [];

      if (byGtin[0] && (!existing[0] || Number(existing[0].id) !== Number(byGtin[0].id))) {
        if (existing[0]) {
          // Two stored products would claim the same barcode. Stop rather than merge or overwrite either one.
          throw new Error(`Line ${row.line}: GTIN ${gtin} already belongs to product "${byGtin[0].slug}", but product_slug "${row.productSlug}" also exists`);
        }
        // Same barcode, different slug: this is the same product sold by another retailer. Attach the offer to the
        // stored product. Its name, description and specs stay as they are: they came from another authorised source.
        productIds.set(row.productSlug, byGtin[0].id);
        counts.productsMatchedByGtin += 1;
      } else if (existing[0]) {
        if (gtin && existing[0].gtin && existing[0].gtin !== gtin) {
          throw new Error(`Line ${row.line}: product_slug "${row.productSlug}" is stored with a different GTIN`);
        }
        await tx.query(
          `UPDATE products SET name = ?, brand = ?, gtin = COALESCE(?, gtin), description = ?, image_url = ?, specs = ?, category_id = ?
           WHERE id = ?`,
          [row.productName, row.brand, gtin, row.description, row.imageUrl, specsJson, categoryId, existing[0].id],
        );
        productIds.set(row.productSlug, existing[0].id);
        counts.productsUpdated += 1;
      } else {
        const inserted = await tx.query(
          `INSERT INTO products (slug, name, brand, gtin, description, image_url, specs, category_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [row.productSlug, row.productName, row.brand, gtin, row.description, row.imageUrl, specsJson, categoryId],
        );
        productIds.set(row.productSlug, inserted.insertId);
        counts.productsCreated += 1;
      }
    }

    for (const row of rows) {
      const productId = productIds.get(row.productSlug);
      const retailerId = retailerIds.get(row.retailerSlug);
      const sourceRef = `${sourceFile}:${row.line}`;
      const existing = await tx.query(
        'SELECT id, price_cents FROM product_offers WHERE product_id = ? AND retailer_id = ? LIMIT 1',
        [productId, retailerId],
      );

      if (existing[0]) {
        await tx.query(
          `UPDATE product_offers
           SET price_cents = ?, currency = ?, product_url = ?, in_stock = ?, source_ref = ?, last_checked_at = NOW()
           WHERE id = ?`,
          [row.priceCents, row.currency, row.productUrl, row.inStock ? 1 : 0, sourceRef, existing[0].id],
        );
        counts.offersUpdated += 1;
        if (Number(existing[0].price_cents) !== row.priceCents) {
          await tx.query('INSERT INTO price_history (offer_id, price_cents) VALUES (?, ?)', [existing[0].id, row.priceCents]);
          counts.priceHistoryRows += 1;
        }
      } else {
        const inserted = await tx.query(
          `INSERT INTO product_offers
             (product_id, retailer_id, price_cents, currency, product_url, in_stock, source_ref, last_checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
          [productId, retailerId, row.priceCents, row.currency, row.productUrl, row.inStock ? 1 : 0, sourceRef],
        );
        counts.offersCreated += 1;
        await tx.query('INSERT INTO price_history (offer_id, price_cents) VALUES (?, ?)', [inserted.insertId, row.priceCents]);
        counts.priceHistoryRows += 1;
      }
    }

    return counts;
  });
}
