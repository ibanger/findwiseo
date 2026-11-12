import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSupportedCurrency, SUPPORTED_CURRENCIES } from './currencies.js';

// Loads server/.env using Node's built-in loader (Node 20.12+). Values already set in the real environment win.
const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = path.join(serverRoot, '.env');
// FINDWISEO_IGNORE_ENV_FILE=1 skips the file: configuration tests use it so a developer's own .env cannot change
// what they check.
if (process.env.FINDWISEO_IGNORE_ENV_FILE !== '1' && fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// Session lifetime in seconds, from a value such as "30m", "2h" or "7d".
// Both the JWT expiry and the cookie lifetime are derived from it, so they cannot drift apart.
const DURATION_UNITS = { s: 1, m: 60, h: 3600, d: 86400 };
export function parseDurationSeconds(value) {
  const match = /^(\d{1,6})([smhd])$/.exec(String(value).trim());
  if (!match) return null;
  const seconds = Number(match[1]) * DURATION_UNITS[match[2]];
  return seconds > 0 ? seconds : null;
}

const isProduction = process.env.NODE_ENV === 'production';

const sessionTtlSeconds = parseDurationSeconds(process.env.JWT_EXPIRES_IN || '2h');
if (sessionTtlSeconds === null) {
  throw new Error('JWT_EXPIRES_IN must be a whole number followed by s, m, h or d, for example 2h');
}

const marketCurrency = (process.env.DEFAULT_CURRENCY || 'INR').toUpperCase();
if (!isSupportedCurrency(marketCurrency)) {
  throw new Error(`DEFAULT_CURRENCY must be one of ${SUPPORTED_CURRENCIES.join(', ')}`);
}
// Offers whose price was not refreshed by an import or feed sync within this many hours are not shown.
const offerMaxAgeHours = Number(process.env.OFFER_MAX_AGE_HOURS || 72);
if (!Number.isInteger(offerMaxAgeHours) || offerMaxAgeHours < 1 || offerMaxAgeHours > 8760) {
  throw new Error('OFFER_MAX_AGE_HOURS must be a whole number of hours between 1 and 8760');
}

const cuelinksChannelId = process.env.CUELINKS_CHANNEL_ID ? Number(process.env.CUELINKS_CHANNEL_ID) : null;
if (cuelinksChannelId !== null && (!Number.isInteger(cuelinksChannelId) || cuelinksChannelId <= 0)) {
  throw new Error('CUELINKS_CHANNEL_ID must be a positive whole number (your Cuelinks channel id)');
}
// Link conversion happens while the shopper waits for the retailer tab, so it must be quick. On timeout the plain
// retailer URL is used instead.
const cuelinksTimeoutMs = Number(process.env.CUELINKS_TIMEOUT_MS || 3000);
if (!Number.isInteger(cuelinksTimeoutMs) || cuelinksTimeoutMs < 500 || cuelinksTimeoutMs > 30000) {
  throw new Error('CUELINKS_TIMEOUT_MS must be between 500 and 30000');
}
if (process.env.CUELINKS_WEBHOOK_SECRET && process.env.CUELINKS_WEBHOOK_SECRET.length < 24) {
  throw new Error('CUELINKS_WEBHOOK_SECRET must be at least 24 characters');
}

// Stable, free-tier model per https://aistudio.google.com/docs/models and /docs/pricing (read 2026-11-11).
// Override with GEMINI_MODEL when Google retires or replaces it.
const geminiModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
if (!/^[a-z0-9][a-z0-9.-]{2,80}$/.test(geminiModel)) throw new Error('GEMINI_MODEL must be a Gemini model code such as gemini-3.5-flash-lite');
const intSetting = (name, fallback, min, max) => {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  return value;
};
const geminiTimeoutMs = intSetting('GEMINI_TIMEOUT_MS', 20000, 1000, 120000);
const geminiMaxOutputTokens = intSetting('GEMINI_MAX_OUTPUT_TOKENS', 1024, 64, 8192);
const assistantDailyLimit = intSetting('ASSISTANT_DAILY_LIMIT', 200, 0, 1000000);

// Public address of the site, used in links inside emails (verification, password reset, alerts, unsubscribe).
const appUrl = (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, '');
const mailTransport = (process.env.MAIL_TRANSPORT || (isProduction ? 'smtp' : 'log')).toLowerCase();
if (!['disabled', 'log', 'smtp'].includes(mailTransport)) throw new Error('MAIL_TRANSPORT must be disabled, log or smtp');

const trustProxy = process.env.TRUST_PROXY === undefined ? 1 : process.env.TRUST_PROXY === 'false' ? false : Number(process.env.TRUST_PROXY);
if (trustProxy !== false && (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 5)) {
  throw new Error('TRUST_PROXY must be false or the number of proxies in front of Node (0-5)');
}

// Google Sign-In (OAuth 2.0 authorization code flow with PKCE). Enabled only when both id and secret are set.
// The callback must be registered exactly in Google Cloud Console and must be on the site origin, because the
// session cookie is set on the callback response.
const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
const googleCallbackUrl = (process.env.GOOGLE_CALLBACK_URL || `${appUrl}/api/auth/google/callback`).trim();
if (googleClientId || googleClientSecret) {
  if (!googleClientId || !googleClientSecret) throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together');
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(googleClientId)) throw new Error('GOOGLE_CLIENT_ID must be the client ID ending in .apps.googleusercontent.com');
  let parsed;
  try { parsed = new URL(googleCallbackUrl); } catch { throw new Error('GOOGLE_CALLBACK_URL must be an absolute URL'); }
  if (parsed.pathname !== '/api/auth/google/callback' || parsed.search || parsed.hash) throw new Error('GOOGLE_CALLBACK_URL must end with /api/auth/google/callback and have no query or fragment');
}

// SMTP port and TLS mode must agree, or every email fails at send time. Resend (the chosen provider) documents
// 465/2465 for TLS from the start and 587/2587/25 for STARTTLS (https://resend.com/docs/send-with-supabase-smtp).
const IMPLICIT_TLS_PORTS = [465, 2465];
const STARTTLS_PORTS = [25, 587, 2587];
if (mailTransport === 'smtp' && process.env.SMTP_HOST) {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true';
  if (IMPLICIT_TLS_PORTS.includes(port) && !secure) throw new Error(`SMTP_PORT=${port} needs SMTP_SECURE=true (TLS from the start)`);
  if (STARTTLS_PORTS.includes(port) && secure) throw new Error(`SMTP_PORT=${port} needs SMTP_SECURE=false (STARTTLS)`);
  if (/(^|\.)resend\.com$/i.test(process.env.SMTP_HOST.trim()) && (process.env.SMTP_USER || '') !== 'resend') {
    throw new Error('For Resend SMTP, SMTP_USER must be the word "resend" (the API key goes in SMTP_PASSWORD)');
  }
}
if (process.env.MAIL_FROM && !/<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>$|^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(process.env.MAIL_FROM.trim())) {
  throw new Error('MAIL_FROM must be an address such as alerts@your-domain or "findwiseo <alerts@your-domain>"');
}

const marketCountry = (process.env.DEFAULT_COUNTRY || 'IN').toUpperCase();
if (!/^[A-Z]{2}$/.test(marketCountry)) {
  throw new Error('DEFAULT_COUNTRY must be a 2-letter country code');
}

// Development-only fallback. It is never used when NODE_ENV=production.
const DEV_JWT_SECRET = 'dev-only-not-a-secret-replace-before-use-0000';

// Admin sessions are signed with their own secret, so a leaked customer secret cannot mint admin sessions.
// Without ADMIN_JWT_SECRET in production the admin API stays switched off (every /api/admin request gets 503).
const DEV_ADMIN_JWT_SECRET = 'dev-only-admin-not-a-secret-replace-before-use-0000';
const adminJwtSecret = (process.env.ADMIN_JWT_SECRET || '').trim() || (isProduction ? '' : DEV_ADMIN_JWT_SECRET);
if (adminJwtSecret && isProduction && adminJwtSecret.length < 32) throw new Error('ADMIN_JWT_SECRET must be at least 32 characters');
if (adminJwtSecret && process.env.JWT_SECRET && adminJwtSecret === process.env.JWT_SECRET) {
  throw new Error('ADMIN_JWT_SECRET must be different from JWT_SECRET');
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  port: Number(process.env.PORT || 4000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',

  // Launch market. Listing prices, price filters and new-account defaults use this currency and country.
  market: {
    currency: marketCurrency,
    country: marketCountry,
  },

  appUrl,

  web: {
    // Number of reverse proxies in front of Node (Express "trust proxy"): 1 for Caddy or nginx alone, 2 behind a CDN
    // plus a proxy. Rate limits and click records use the client IP that this setting reveals.
    trustProxy: trustProxy,
    // When set, Node also serves the built website from this folder (client/dist), with server-rendered product
    // metadata, sitemap.xml and robots.txt. Leave empty when another server serves the static files.
    clientDistDir: process.env.CLIENT_DIST_DIR || '',
    // One JSON log line per request. On by default in production.
    logRequests: process.env.LOG_REQUESTS ? process.env.LOG_REQUESTS === 'true' : isProduction,
  },

  // Outgoing email. "smtp" works with any provider's SMTP service; "log" (development only) prints messages to the
  // console instead of sending them; "disabled" keeps them queued.
  mail: {
    transport: mailTransport,
    from: process.env.MAIL_FROM || '',
    contactInbox: process.env.CONTACT_INBOX || '',
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER || '',
      password: process.env.SMTP_PASSWORD || '',
    },
  },

  catalogue: {
    // A price older than this is treated as unverified and hidden from listings, product pages and comparisons.
    offerMaxAgeHours,
  },

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: required('DB_USER', 'findwiseo'),
    password: process.env.DB_PASSWORD || '',
    database: required('DB_NAME', 'findwiseo'),
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  },

  auth: {
    jwtSecret: required('JWT_SECRET', isProduction ? undefined : DEV_JWT_SECRET),
    sessionTtlSeconds,
    cookieSecure: process.env.COOKIE_SECURE === 'true' || isProduction,
  },

  // Admin panel. Sessions last 8 hours at most and are re-checked against the database on every request.
  admin: {
    jwtSecret: adminJwtSecret,
    enabled: Boolean(adminJwtSecret),
    sessionTtlSeconds: 8 * 60 * 60,
  },

  // Cuelinks Publisher API v3. Only the API key is required: without CUELINKS_CHANNEL_ID, links/convert uses the
  // account's default channel (documented behaviour). The webhook secret enables the postback endpoint.
  cuelinks: {
    apiKey: process.env.CUELINKS_API_KEY || '',
    channelId: cuelinksChannelId,
    webhookSecret: process.env.CUELINKS_WEBHOOK_SECRET || '',
    timeoutMs: cuelinksTimeoutMs,
  },

  google: {
    clientId: googleClientId,
    clientSecret: googleClientSecret,
    callbackUrl: googleCallbackUrl,
  },

  // Google Gemini (docs/AI_ASSISTANT.md). GEMINI_API_KEY is the documented variable name; AI_API_KEY is still read
  // for configurations written before Phase 5. The key is only ever sent to Google, never to the browser.
  ai: {
    apiKey: process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '',
    model: geminiModel,
    timeoutMs: geminiTimeoutMs,
    maxOutputTokens: geminiMaxOutputTokens,
    // Requests to Gemini per UTC day, across all visitors. Protects the free quota; 0 switches the assistant off.
    dailyRequestLimit: assistantDailyLimit,
  },
};

if (isProduction) {
  const problems = [];
  if (env.auth.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (env.auth.jwtSecret === DEV_JWT_SECRET) problems.push('JWT_SECRET must not use the development default');
  if (!env.db.password) problems.push('DB_PASSWORD must be set');
  if (!/^https:\/\//.test(env.clientOrigin)) problems.push('CLIENT_ORIGIN must be an https URL');
  if (!env.auth.cookieSecure) problems.push('cookies must be Secure in production');
  if (!/^https:\/\//.test(env.appUrl)) problems.push('APP_URL must be the https address of the site');
  if (env.google.clientId && !/^https:\/\//.test(env.google.callbackUrl)) problems.push('GOOGLE_CALLBACK_URL must be https in production');
  if (env.google.clientId && new URL(env.google.callbackUrl).origin !== new URL(env.appUrl).origin) problems.push('GOOGLE_CALLBACK_URL must be on the APP_URL origin (the session cookie is set there)');
  if (env.mail.transport === 'log') problems.push('MAIL_TRANSPORT=log prints emails, including one-time links, and is for development only');
  if (env.mail.transport === 'smtp' && (!env.mail.smtp.host || !env.mail.from)) problems.push('MAIL_TRANSPORT=smtp needs SMTP_HOST and MAIL_FROM');
  if (problems.length) {
    throw new Error(`Refusing to start in production: ${problems.join('; ')}`);
  }
}
