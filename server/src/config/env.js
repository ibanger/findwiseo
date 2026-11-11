import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSupportedCurrency, SUPPORTED_CURRENCIES } from './currencies.js';

// Loads server/.env using Node's built-in loader (Node 20.12+). Values already set in the real environment win.
const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = path.join(serverRoot, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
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

const marketCountry =(process.env.DEFAULT_COUNTRY || 'IN').toUpperCase();
if (!/^[A-Z]{2}$/.test(marketCountry)) {
  throw new Error('DEFAULT_COUNTRY must be a 2-letter country code');
}

// Development-only fallback. It is never used when NODE_ENV=production.
const DEV_JWT_SECRET = 'dev-only-not-a-secret-replace-before-use-0000';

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

  cuelinks: {
    apiKey: process.env.CUELINKS_API_KEY || '',
    channelId: process.env.CUELINKS_CHANNEL_ID || '',
  },

  ai: {
    apiKey: process.env.AI_API_KEY || '',
  },
};

if (isProduction) {
  const problems = [];
  if (env.auth.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (env.auth.jwtSecret === DEV_JWT_SECRET) problems.push('JWT_SECRET must not use the development default');
  if (!env.db.password) problems.push('DB_PASSWORD must be set');
  if (!/^https:\/\//.test(env.clientOrigin)) problems.push('CLIENT_ORIGIN must be an https URL');
  if (!env.auth.cookieSecure) problems.push('cookies must be Secure in production');
  if (problems.length) {
    throw new Error(`Refusing to start in production: ${problems.join('; ')}`);
  }
}
