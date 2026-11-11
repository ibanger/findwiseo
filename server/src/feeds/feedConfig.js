// Loads and validates the authorised product feed configuration (server/feeds.config.json, git-ignored).
//
// A feed is a product catalogue that a retailer or affiliate network has authorised you to use, delivered as CSV
// over HTTPS. Each feed maps its own column names onto the catalogue columns accepted by the CSV importer, so feed
// rows pass exactly the same validation and are written by the same transactional writer.
//
// Feed URLs often carry an access token. Write such parts as ${ENV_VAR_NAME}; they are filled in from the server
// environment at run time. The resolved URL is never printed or stored: only the feed name and the host are shown.
import fs from 'node:fs';
import { z } from 'zod';
import { REQUIRED_COLUMNS, OPTIONAL_COLUMNS } from '../importers/catalogueRules.js';

const CATALOGUE_COLUMNS = [...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MB = 1024 * 1024;

// Column names are checked in superRefine below, so the error lists the valid names whatever the zod version.
const columnName = z.string();

const feedSchema = z
  .object({
    name: z.string().regex(SLUG, 'Use lowercase letters, digits and hyphens'),
    enabled: z.boolean().default(true),
    format: z.literal('csv'),
    url: z.string().min(1),
    // catalogue column -> the feed's own header name
    columns: z.record(columnName, z.string().min(1)).default({}),
    // catalogue column -> a fixed value for every row (for example the retailer for a single-merchant feed)
    constants: z.record(columnName, z.string()).default({}),
    // Builds product_slug from a feed column when the feed has no slug of its own: <prefix>-<value>, slugified.
    productSlug: z.object({ from: z.string().min(1), prefix: z.string().regex(SLUG).optional() }).strict().optional(),
    // "decimal": prices must already look like 1299 or 1299.50. "localised": also accept 1,299.00, ₹1,299 or INR 1299.
    priceFormat: z.enum(['decimal', 'localised']).default('decimal'),
    // "reject-feed": one invalid row stops the whole sync (nothing is written).
    // "skip-rows": invalid rows are left out and counted; the rest is written.
    onInvalidRows: z.enum(['reject-feed', 'skip-rows']).default('reject-feed'),
    maxBytes: z.number().int().positive().max(200 * MB).default(50 * MB),
    maxRows: z.number().int().positive().max(200_000).default(50_000),
    timeoutMs: z.number().int().min(1000).max(300_000).default(60_000),
  })
  .strict()
  .superRefine((feed, ctx) => {
    for (const group of ['columns', 'constants']) {
      for (const column of Object.keys(feed[group])) {
        if (!CATALOGUE_COLUMNS.includes(column)) {
          ctx.addIssue({ code: 'custom', path: [group, column], message: `Unknown catalogue column "${column}". Must be one of: ${CATALOGUE_COLUMNS.join(', ')}` });
        }
      }
    }
    for (const column of REQUIRED_COLUMNS) {
      const provided = feed.columns[column] || feed.constants[column] !== undefined || (column === 'product_slug' && feed.productSlug);
      if (!provided) {
        ctx.addIssue({ code: 'custom', path: ['columns', column], message: `Required column "${column}" is not mapped` });
      }
    }
    for (const column of Object.keys(feed.columns)) {
      if (feed.constants[column] !== undefined) {
        ctx.addIssue({ code: 'custom', path: ['constants', column], message: `"${column}" is both mapped and constant` });
      }
    }
  });

const configSchema = z.object({ feeds: z.array(feedSchema) }).strict();

// Replaces ${NAME} with process.env.NAME. Returns { url } or { missing: [names] }.
export function resolveFeedUrl(template, environment = process.env) {
  const missing = [];
  const url = template.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => {
    const value = environment[name];
    if (!value) {
      missing.push(name);
      return '';
    }
    return encodeURIComponent(value);
  });
  return missing.length ? { missing } : { url };
}

// The only part of a feed URL that is safe to show in logs.
export function feedHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return 'invalid-url';
  }
}

export function parseFeedConfig(json) {
  const result = configSchema.safeParse(json);
  if (!result.success) {
    const details = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid feed configuration: ${details}`);
  }
  const names = new Set();
  for (const feed of result.data.feeds) {
    if (names.has(feed.name)) throw new Error(`Invalid feed configuration: duplicate feed name "${feed.name}"`);
    names.add(feed.name);
  }
  return result.data;
}

export function loadFeedConfig(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`Feed configuration not found: ${file}. Copy feeds.config.example.json and add your authorised feeds.`);
  }
  let json;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Feed configuration is not valid JSON: ${error.message}`);
  }
  return parseFeedConfig(json);
}

// Resolves a configured feed into something the sync can run, or explains why it cannot run.
export function prepareFeed(feed, environment = process.env) {
  if (!feed.enabled) return { ready: false, reason: 'disabled in configuration' };
  const resolved = resolveFeedUrl(feed.url, environment);
  if (resolved.missing) return { ready: false, reason: `environment variable(s) not set: ${resolved.missing.join(', ')}` };
  let parsed;
  try {
    parsed = new URL(resolved.url);
  } catch {
    return { ready: false, reason: 'url is not a valid URL' };
  }
  if (parsed.protocol !== 'https:') return { ready: false, reason: 'url must use https' };
  if (parsed.username || parsed.password) return { ready: false, reason: 'url must not embed a username or password' };
  return { ready: true, url: resolved.url, host: parsed.host };
}
