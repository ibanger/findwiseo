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
// Load the Cuelinks adapter so it is registered (it stays inactive until configured).
import './services/retailerIntegrations/cuelinks.js';
// Register the Gemini assistant provider (it stays inactive until GEMINI_API_KEY is set).
import './services/assistant/geminiProvider.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use('/api', apiLimiter);
  app.use(optionalAuth);
  app.use('/api', csrfProtection);
  app.use('/api', apiRoutes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
