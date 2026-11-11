import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { notFound, forbidden, badRequest } from '../utils/httpError.js';
import { recordTransactionPostback } from '../services/affiliate/cuelinksSync.js';

// Cuelinks "Transaction Update" postback (Global Postback, configured in the Cuelinks dashboard).
// Cuelinks documents no signature: authenticity rests on a constant parameter that only Cuelinks and this server
// know. Configure the postback with a constant parameter named "secret" set to CUELINKS_WEBHOOK_SECRET.
// POST (form-encoded body) is recommended: with GET, the secret appears in URLs and may end up in proxy logs.

function secretMatches(given) {
  const expected = Buffer.from(env.cuelinks.webhookSecret);
  const actual = Buffer.from(typeof given === 'string' ? given : '');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export async function cuelinksTransactionPostback(req, res) {
  // Disabled until a secret is configured, so an unconfigured server never accepts postbacks.
  if (!env.cuelinks.webhookSecret) throw notFound('Route not found');
  const params = req.method === 'GET' ? req.query : req.body || {};
  if (!secretMatches(params.secret)) throw forbidden('Invalid postback secret');
  const result = await recordTransactionPostback(params);
  if (!result.ok) throw badRequest(result.reason);
  // Cuelinks retries on any non-2xx response, so a stored postback must answer 200.
  res.status(200).json({ ok: true });
}
