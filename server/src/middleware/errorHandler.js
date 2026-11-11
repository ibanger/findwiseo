import { HttpError } from '../utils/httpError.js';
import { env } from '../config/env.js';

// Centralised error handling. Never leaks stack traces or SQL text to clients.
export function notFoundHandler(req, res) {
  res.status(404).json({ error: { message: 'Route not found' } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: { message: err.message, details: err.details },
    });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'Malformed JSON body' } });
  }
  // Unknown error: log server-side, return generic message.
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  return res.status(500).json({
    error: { message: env.isProduction ? 'Internal server error' : err.message },
  });
}
