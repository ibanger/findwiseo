import { HttpError } from '../utils/httpError.js';
import { env } from '../config/env.js';
import { log } from './requestLog.js';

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
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { message: 'Request body is too large' } });
  }
  // Other body-parser client errors (unsupported charset or encoding, aborted request) carry a safe 4xx status.
  if (err?.expose === true && Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: { message: 'Invalid request body' } });
  }
  // Unknown error: log server-side, return generic message.
  log('error', 'unhandled error', {
    reqId: req.id,
    method: req.method,
    path: String(req.originalUrl || '').split('?')[0],
    error: err?.message,
    stack: env.isProduction ? undefined : err?.stack,
  });
  return res.status(500).json({
    error: { message: env.isProduction ? 'Internal server error' : err.message },
  });
}
