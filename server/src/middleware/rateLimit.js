import rateLimit from 'express-rate-limit';

const standard = { standardHeaders: 'draft-7', legacyHeaders: false };

export const apiLimiter = rateLimit({
  ...standard,
  windowMs: 15 * 60 * 1000,
  limit: 600,
  message: { error: { message: 'Too many requests, try again later' } },
});

// The AI assistant is open to everyone, so each IP gets a short burst limit and a daily limit.
// These protect the free Gemini quota; a global daily cap on provider calls is added with the provider itself.
export const assistantBurstLimiter = rateLimit({
  ...standard,
  windowMs: 60 * 1000,
  limit: 6,
  message: { error: { message: 'You are asking questions too quickly. Wait a minute and try again.' } },
});

export const assistantDailyLimiter = rateLimit({
  ...standard,
  windowMs: 24 * 60 * 60 * 1000,
  limit: 50,
  message: { error: { message: 'Daily question limit reached. Try again tomorrow.' } },
});

// Contact messages are stored for a person to read, so a low limit stops the outbox being flooded.
export const contactLimiter = rateLimit({
  ...standard,
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: { error: { message: 'Too many messages. Try again later.' } },
});

// Per-account limit on failed logins, on top of the per-IP limit below: 10 failed attempts per email per 15 minutes,
// so spreading guesses across many IP addresses does not help. Successful logins do not count.
export const loginAccountLimiter = rateLimit({
  ...standard,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${String(req.body?.email || '').trim().toLowerCase().slice(0, 255)}`,
  message: { error: { message: 'Too many failed attempts for this account. Try again in 15 minutes or reset your password.' } },
});

// Tight limit on login/register to slow credential stuffing.
export const authLimiter = rateLimit({
  ...standard,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { error: { message: 'Too many attempts, try again later' } },
});
