// Downloads an authorised CSV feed over HTTPS and maps it onto catalogue columns.
// Pure mapping functions are exported separately so they can be tested without any network access.
import zlib from 'node:zlib';
import { csvToRecords } from '../importers/csv.js';
import { REQUIRED_COLUMNS, OPTIONAL_COLUMNS } from '../importers/catalogueRules.js';

const CATALOGUE_COLUMNS = [...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS];
const MAX_DECOMPRESSED_FACTOR = 4;

// Lowercase, ASCII-only slug. Accented letters keep their base letter. Returns '' when nothing usable is left.
export function slugify(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200)
    .replace(/-+$/g, '');
}

// Accepts "1,299.00", "₹1,299", "INR 1299", "Rs. 1,299.50". Returns the plain decimal text ("1299.00") for the
// importer's own strict check. Anything else is returned unchanged, so the importer rejects it with a clear error.
// Commas are always thousands separators here: Indian and international feeds both use "." for decimals.
export function normaliseLocalisedPrice(raw) {
  const text = String(raw ?? '').trim();
  const stripped = text.replace(/^(?:₹|rs\.?|inr|\$|usd|£|gbp|€|eur)\s*/i, '').replace(/\s*(?:inr|usd|gbp|eur)$/i, '');
  if (/^\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?$/.test(stripped) || /^\d+(?:\.\d{1,2})?$/.test(stripped)) {
    return stripped.replace(/,/g, '');
  }
  return text;
}

// Maps parsed feed records onto catalogue records. Returns { headers, records, problems }.
// problems lists feed headers named in the mapping that the file does not have.
export function mapFeedRecords(parsed, feed) {
  const feedHeaders = new Set(parsed.headers);
  const problems = [];
  const wanted = Object.entries(feed.columns).map(([column, header]) => [column, header.trim().toLowerCase()]);
  for (const [, header] of wanted) {
    if (!feedHeaders.has(header)) problems.push(`Feed has no column "${header}"`);
  }
  const slugSource = feed.productSlug ? feed.productSlug.from.trim().toLowerCase() : null;
  if (slugSource && !feedHeaders.has(slugSource)) problems.push(`Feed has no column "${slugSource}"`);

  const headers = CATALOGUE_COLUMNS.filter(
    (c) => feed.columns[c] || feed.constants[c] !== undefined || (c === 'product_slug' && feed.productSlug),
  );

  const records = parsed.records.map(({ line, values }) => {
    const out = {};
    for (const [column, header] of wanted) out[column] = (values[header] ?? '').trim();
    for (const [column, value] of Object.entries(feed.constants)) out[column] = value;
    if (!out.product_slug && slugSource) {
      const base = slugify(values[slugSource]);
      out.product_slug = base ? slugify(feed.productSlug.prefix ? `${feed.productSlug.prefix}-${base}` : base) : '';
    }
    if (out.price !== undefined && feed.priceFormat === 'localised') out.price = normaliseLocalisedPrice(out.price);
    return { line, values: out };
  });

  return { headers, records, problems };
}

// Downloads the feed with a byte cap and a timeout. Gzip files (by content, not by name) are decompressed with a cap.
// fetchImpl is the global fetch in production; tests pass their own function.
export async function downloadFeed({ url, maxBytes, timeoutMs }, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'text/csv, application/gzip, application/octet-stream, */*' },
  });
  if (!response.ok) throw new Error(`Feed request failed with HTTP ${response.status}`);
  const declared = Number(response.headers.get('content-length'));
  if (declared && declared > maxBytes) throw new Error(`Feed is ${declared} bytes; the limit is ${maxBytes}`);

  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > maxBytes) throw new Error(`Feed exceeded the ${maxBytes}-byte limit`);
    chunks.push(chunk);
  }
  let bytes = Buffer.concat(chunks);
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    bytes = zlib.gunzipSync(bytes, { maxOutputLength: maxBytes * MAX_DECOMPRESSED_FACTOR });
  }
  return bytes.toString('utf8');
}

export function parseFeedText(text, feed) {
  return mapFeedRecords(csvToRecords(text), feed);
}
