import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { optionalAuth } from './middleware/auth.js';
import { csrfProtection } from './middleware/csrf.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestId, requestLogger } from './middleware/requestLog.js';
import { mountSite } from './web/site.js';
// Load the Cuelinks adapter so it is registered (it stays inactive until configured).
import './services/retailerIntegrations/cuelinks.js';
// Register the Gemini assistant provider (it stays inactive until GEMINI_API_KEY is set).
import './services/assistant/geminiProvider.js';

// Content Security Policy for the site and API. Scripts and connections: this origin only. Images: this origin
// plus any https host, because product images come from retailers' own servers. Fonts: Google Fonts (Inter).
export const CSP_DIRECTIVES = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com'],
  imgSrc: ["'self'", 'data:', 'https:'],
  connectSrc: ["'self'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  upgradeInsecureRequests: [],
};

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.web.trustProxy);
  app.use(requestId);
  app.use(requestLogger({ enabled: env.web.logRequests }));
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: env.isProduction ? CSP_DIRECTIVES : { ...CSP_DIRECTIVES, upgradeInsecureRequests: null } },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false, // retailer product images are cross-origin and do not send CORP headers
  }));
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use('/api', apiLimiter);
  // Session check only where it is used: not on static files or page HTML.
  app.use('/api', optionalAuth);
  app.use('/api', csrfProtection);
  app.use('/api', apiRoutes);
  app.use('/api', notFoundHandler);
  if (env.web.clientDistDir) mountSite(app, env.web.clientDistDir);
  app.use(errorHandler);

  return app;
}
