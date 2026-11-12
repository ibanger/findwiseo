import crypto from 'node:crypto';

// Structured logging. One JSON object per line, ready for journald, Loki or any log service.
// Logged: time, request id, method, path WITHOUT the query string (it can carry one-time tokens), status, duration.
// Never logged: query strings, bodies, cookies, headers.
export function log(level, message, fields = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg: message, ...fields });
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}

export function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  next();
}

export function requestLogger({ enabled }) {
  return (req, res, next) => {
    if (!enabled) return next();
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      log(res.statusCode >= 500 ? 'error' : 'info', 'request', {
        reqId: req.id,
        method: req.method,
        path: req.originalUrl.split('?')[0].slice(0, 300),
        status: res.statusCode,
        ms: Math.round(ms),
      });
    });
    return next();
  };
}
