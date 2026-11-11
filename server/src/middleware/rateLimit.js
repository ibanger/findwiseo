import rateLimit from 'express-rate-limit';

const standard = { standardHeaders: 'draft-7', legacyHeaders: false };

export const apiLimiter = rateLimit({
  ...standard,
  windowMs: 15 * 60 * 1000,
  limit: 600,
  message: { error: { message: 'Too many requests, try again later' } },
});

// Tight limit on login/register to slow credential stuffing.
export const authLimiter = rateLimit({
  ...standard,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { error: { message: 'Too many attempts, try again later' } },
});
