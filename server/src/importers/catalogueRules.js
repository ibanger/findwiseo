// Validation rules for authorised catalogue CSV files.
// The importer never creates records that are not in the file. Every field is checked before anything is written.

export const REQUIRED_COLUMNS = [
  'product_slug',
  'product_name',
  'retailer_slug',
  'retailer_name',
  'retailer_website_url',
  'product_url',
  'price',
  'currency',
  'in_stock',
];

export const OPTIONAL_COLUMNS = ['brand', 'category_slug', 'category_name', 'description', 'image_url', 'specs_json', 'gtin', 'parent_category_slug', 'parent_category_name'];

// GTIN (EAN-13, UPC-12, GTIN-8, GTIN-14) with the GS1 check digit verified, returned as 14 digits.
// Normalising to 14 digits makes a UPC-12 and the EAN-13 of the same product compare equal.
// Returns null when the value is not a valid GTIN. Spaces and hyphens are ignored.
export function normaliseGtin(raw) {
  const digits = String(raw ?? '').replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(digits)) return null;
  const padded = digits.padStart(14, '0');
  if (/^0+$/.test(padded)) return null;
  let sum = 0;
  for (let i = 0; i < 13; i += 1) {
    sum += Number(padded[i]) * (i % 2 === 0 ? 3 : 1);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(padded[13]) ? padded : null;
}

import { SUPPORTED_CURRENCIES } from '../config/currencies.js';

// Launch market is India, so INR is first. Other currencies are accepted for the international-ready schema.
// Kept as a named export for existing callers; the list itself lives in config/currencies.js.
export const ALLOWED_CURRENCIES = SUPPORTED_CURRENCIES;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PRICE_PATTERN = /^(\d{1,8})(?:\.(\d{1,2}))?$/;
const MAX_PRICE_PAISE = 1_000_000_000; // 10,000,000.00 in the currency's main unit. Guards against typos like an extra zero.
const MAX_URL_LENGTH = 1000;

// Test-only fixtures use this slug prefix and the reserved .invalid domain. They must never reach a real database.
export const TEST_FIXTURE_PREFIX = 'test-only-';

export function findTestFixtureRows(rows) {
  return rows.filter((r) => r.productSlug.startsWith(TEST_FIXTURE_PREFIX) || r.retailerSlug.startsWith(TEST_FIXTURE_PREFIX));
}

export function isSlug(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 220 && SLUG_PATTERN.test(value);
}

// Converts a decimal string such as "1299" or "1299.5" to integer minor units (paise or cents).
// Integer arithmetic only, so no floating-point rounding can change the stored amount.
export function parsePriceToMinorUnits(raw) {
  const match = PRICE_PATTERN.exec(raw);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const minor = whole * 100 + fraction;
  if (minor <= 0 || minor > MAX_PRICE_PAISE) return null;
  return minor;
}

export function parseHttpUrl(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_URL_LENGTH) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname.includes('.')) return null;
  if (url.username || url.password) return null; // no credentials embedded in stored URLs
  return url.href;
}

export function parseBoolean(raw) {
  const value = String(raw).trim().toLowerCase();
  if (['true', 'yes', '1', 'in stock'].includes(value)) return true;
  if (['false', 'no', '0', 'out of stock'].includes(value)) return false;
  return null;
}

export function parseSpecs(raw) {
  if (raw === '' || raw === undefined) return { ok: true, value: null };
  try {
    const value = JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, message: 'specs_json must be a JSON object' };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, message: 'specs_json is not valid JSON' };
  }
}

// Validates parsed records. Returns normalised rows when there are no errors, and always returns every error found.
export function validateCatalogueRecords({ headers, records }) {
  const errors = [];
  const warnings = [];

  const missingColumns = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  if (missingColumns.length) {
    errors.push({ line: 1, field: 'header', message: `Missing required columns: ${missingColumns.join(', ')}` });
    return { rows: [], errors, warnings };
  }
  const knownColumns = new Set([...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS]);
  const unknown = headers.filter((h) => !knownColumns.has(h));
  if (unknown.length) warnings.push({ line: 1, field: 'header', message: `Ignored unknown columns: ${unknown.join(', ')}` });

  if (records.length === 0) {
    errors.push({ line: 1, field: 'file', message: 'File has a header but no data rows' });
    return { rows: [], errors, warnings };
  }

  const rows = [];
  const seenOffers = new Map(); // product_slug|retailer_slug -> line
  const productFacts = new Map(); // product_slug -> { name, brand }
  const retailerFacts = new Map(); // retailer_slug -> { name, website }
  const gtinOwners = new Map(); // gtin -> { slug, line }

  for (const { line, values: v } of records) {
    const rowErrors = [];
    const fail = (field, message) => rowErrors.push({ line, field, message });

    for (const column of REQUIRED_COLUMNS) {
      if (!v[column]) fail(column, `${column} is required`);
    }

    if (v.product_slug && !isSlug(v.product_slug)) fail('product_slug', 'Use lowercase letters, digits and hyphens only');
    if (v.retailer_slug && !isSlug(v.retailer_slug)) fail('retailer_slug', 'Use lowercase letters, digits and hyphens only');
    if (v.product_name && v.product_name.length > 300) fail('product_name', 'Maximum 300 characters');
    if (v.retailer_name && v.retailer_name.length > 160) fail('retailer_name', 'Maximum 160 characters');
    if (v.brand && v.brand.length > 160) fail('brand', 'Maximum 160 characters');

    const retailerWebsite = parseHttpUrl(v.retailer_website_url);
    if (v.retailer_website_url && !retailerWebsite) fail('retailer_website_url', 'Must be an http or https URL');
    const productUrl = parseHttpUrl(v.product_url);
    if (v.product_url && !productUrl) fail('product_url', 'Must be an http or https URL');
    let imageUrl = null;
    if (v.image_url) {
      imageUrl = parseHttpUrl(v.image_url);
      if (!imageUrl) fail('image_url', 'Must be an http or https URL');
    }

    const priceCents = v.price ? parsePriceToMinorUnits(v.price) : null;
    if (v.price && priceCents === null) fail('price', 'Use a positive decimal number with at most 2 decimals, e.g. 1299 or 1299.50');

    const currency = v.currency.toUpperCase();
    if (v.currency && !ALLOWED_CURRENCIES.includes(currency)) {
      fail('currency', `Currency must be one of ${ALLOWED_CURRENCIES.join(', ')}`);
    }

    const inStock = v.in_stock ? parseBoolean(v.in_stock) : null;
    if (v.in_stock && inStock === null) fail('in_stock', 'Use true or false');

    const specs = parseSpecs(v.specs_json);
    if (!specs.ok) fail('specs_json', specs.message);

    let gtin = null;
    if (v.gtin) {
      gtin = normaliseGtin(v.gtin);
      if (!gtin) {
        fail('gtin', 'Must be a valid GTIN (8, 12, 13 or 14 digits with a correct check digit)');
      } else if (v.product_slug) {
        const owner = gtinOwners.get(gtin);
        if (owner && owner.slug !== v.product_slug) {
          fail('gtin', `The same GTIN is used by product_slug "${owner.slug}" on line ${owner.line}`);
        } else if (!owner) {
          gtinOwners.set(gtin, { slug: v.product_slug, line });
        }
      }
    }

    const hasCategorySlug = Boolean(v.category_slug);
    const hasCategoryName = Boolean(v.category_name);
    if (hasCategorySlug !== hasCategoryName) fail('category_slug', 'category_slug and category_name must be given together');
    if (hasCategorySlug && !isSlug(v.category_slug)) fail('category_slug', 'Use lowercase letters, digits and hyphens only');

    // Optional parent category, which makes category_slug a subcategory.
    const hasParentSlug = Boolean(v.parent_category_slug);
    const hasParentName = Boolean(v.parent_category_name);
    if (hasParentSlug !== hasParentName) fail('parent_category_slug', 'parent_category_slug and parent_category_name must be given together');
    if (hasParentSlug && !hasCategorySlug) fail('parent_category_slug', 'A parent category needs category_slug as well');
    if (hasParentSlug && !isSlug(v.parent_category_slug)) fail('parent_category_slug', 'Use lowercase letters, digits and hyphens only');
    if (hasParentSlug && v.parent_category_slug === v.category_slug) fail('parent_category_slug', 'A category cannot be its own parent');

    const offerKey = `${v.product_slug}|${v.retailer_slug}`;
    if (v.product_slug && v.retailer_slug) {
      if (seenOffers.has(offerKey)) {
        fail('retailer_slug', `Duplicate offer for this product and retailer (first seen on line ${seenOffers.get(offerKey)})`);
      } else {
        seenOffers.set(offerKey, line);
      }
    }

    // The same product_slug must carry identical product attributes on every line. The importer stores one set of
    // attributes per product, so silently keeping the first line's values would drop data from the others.
    if (v.product_slug && v.product_name) {
      const facts = {
        name: v.product_name,
        brand: v.brand || '',
        categorySlug: v.category_slug || '',
        categoryName: v.category_name || '',
        parentCategorySlug: v.parent_category_slug || '',
        parentCategoryName: v.parent_category_name || '',
        description: v.description || '',
        imageUrl: v.image_url || '',
        specsJson: specs.ok && specs.value ? JSON.stringify(specs.value) : '',
        gtin: gtin || '',
      };
      const previous = productFacts.get(v.product_slug);
      if (previous && JSON.stringify(previous.facts) !== JSON.stringify(facts)) {
        fail('product_name', 'Same product_slug has different attributes (name, brand, category, parent category, description, image, specs or GTIN) on another line');
      } else {
        productFacts.set(v.product_slug, { facts });
      }
    }
    if (v.retailer_slug && v.retailer_name && retailerWebsite) {
      const facts = { name: v.retailer_name, website: retailerWebsite };
      const previous = retailerFacts.get(v.retailer_slug);
      if (previous && (previous.name !== facts.name || previous.website !== facts.website)) {
        fail('retailer_name', 'Same retailer_slug has different name or website on another line');
      } else {
        retailerFacts.set(v.retailer_slug, facts);
      }
    }

    if (rowErrors.length) {
      errors.push(...rowErrors);
      continue;
    }

    rows.push({
      line,
      productSlug: v.product_slug,
      productName: v.product_name,
      brand: v.brand || null,
      gtin,
      description: v.description || null,
      imageUrl,
      specs: specs.value,
      categorySlug: hasCategorySlug ? v.category_slug : null,
      categoryName: hasCategoryName ? v.category_name : null,
      parentCategorySlug: hasParentSlug ? v.parent_category_slug : null,
      parentCategoryName: hasParentName ? v.parent_category_name : null,
      retailerSlug: v.retailer_slug,
      retailerName: v.retailer_name,
      retailerWebsiteUrl: retailerWebsite,
      productUrl,
      priceCents,
      currency,
      inStock,
    });
  }

  return { rows: errors.length ? [] : rows, errors, warnings };
}
