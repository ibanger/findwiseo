import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const isProduction = process.env.NODE_ENV === 'production';

// Development-only fallback. It is never used when NODE_ENV=production.
const DEV_JWT_SECRET = 'dev-only-not-a-secret-replace-before-use-0000';

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  port: Number(process.env.PORT || 4000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',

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
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '2h',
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
