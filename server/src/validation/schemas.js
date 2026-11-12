import { z } from 'zod';
import { SUPPORTED_CURRENCIES } from '../config/currencies.js';
import { MARKETS } from '../config/markets.js';

const currencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => SUPPORTED_CURRENCIES.includes(c), { message: `Currency must be one of ${SUPPORTED_CURRENCIES.join(', ')}` });

const email = z.string().trim().toLowerCase().email().max(255);
// bcrypt only reads the first 72 bytes. Longer passwords would be silently truncated, so they are rejected.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes');

export const registerSchema = z.object({
  email,
  password,
  displayName: z.string().trim().min(1).max(120),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export const productSearchSchema = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.string().trim().max(120).optional(),
  retailer: z.string().trim().max(120).optional(),
  brand: z.string().trim().max(160).optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  // Listing prices and price filters use one currency. Defaults to the launch market currency (see productService).
  currency: currencyCode.optional(),
  // "true" or "1" limits results to products with at least one in-stock offer.
  inStock: z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1').optional(),
  // Market: only offers from retailers selling to this country count. Defaults to the launch market.
  country: z.string().trim().toUpperCase().refine((c) => Object.prototype.hasOwnProperty.call(MARKETS, c), { message: 'Unsupported country' }).optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'name']).default('relevance'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const compareSchema = z.object({
  ids: z
    .string()
    .min(1)
    // Four ids of up to 19 digits plus commas fit well within 100 characters. The cap stops an oversized
    // string from being split into a huge array before the max(4) check runs.
    .max(100, 'Too many product ids')
    .transform((value) => value.split(',').map((v) => Number(v.trim())))
    .pipe(z.array(z.number().int().positive()).min(2, 'Select at least 2 products').max(4, 'Compare up to 4 products')),
  country: z.string().trim().toUpperCase().refine((c) => Object.prototype.hasOwnProperty.call(MARKETS, c), { message: 'Unsupported country' }).optional(),
});

export const productIdParam = z.object({
  id: z.coerce.number().int().positive(),
});

export const priceHistoryQuery = z.object({
  days: z.coerce.number().int().min(1).max(365).default(90),
});

export const slugParam = z.object({
  slug: z.string().trim().min(1).max(220),
});

export const wishlistAddSchema = z.object({
  productId: z.number().int().positive(),
});

export const alertCreateSchema = z.object({
  productId: z.number().int().positive(),
  targetPrice: z.number().int().positive().max(1_000_000_000),
  // Currency of the target price. Defaults to the launch market currency.
  currency: currencyCode.optional(),
});

// Launch currency is INR. Other currencies are accepted for the international-ready schema.
// Re-exported for existing callers; the list itself lives in config/currencies.js.
export { SUPPORTED_CURRENCIES };

export const preferencesSchema = z.object({
  currency: currencyCode.optional(),
  country: z.string().trim().toUpperCase().refine((c) => Object.prototype.hasOwnProperty.call(MARKETS, c), { message: `Country must be one of ${Object.keys(MARKETS).join(', ')}` }).optional(),
  emailNotifications: z.boolean().optional(),
});

export const CONTACT_TOPICS = ['general', 'partnership', 'privacy', 'grievance', 'legal'];

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email,
  topic: z.enum(CONTACT_TOPICS).default('general'),
  message: z.string().trim().min(10).max(3000),
});

export const assistantQuerySchema = z.object({
  question: z.string().trim().min(3).max(1000),
  budget: z.number().int().positive().max(1_000_000_000).optional(),
  // Earlier turns of this conversation, oldest first. Kept short so a request stays small.
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(2000) }).strict())
    .max(8)
    .default([]),
  // Products shown in the previous answer, so follow-up questions can refer to them.
  contextProductIds: z.array(z.number().int().positive()).max(4).default([]),
});

export const offerIdParam = z.object({
  offerId: z.coerce.number().int().positive(),
});

export const suggestSchema = z.object({
  q: z.string().trim().min(1).max(100),
});

const oneTimeToken = z.string().trim().min(20).max(200);

export const verifyEmailSchema = z.object({ token: oneTimeToken });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: oneTimeToken, password });
export const unsubscribeSchema = z.object({ u: z.coerce.number().int().positive(), t: z.string().min(10).max(200) });
// Password accounts confirm with their password; Google-only accounts type DELETE (checked in the service).
export const deleteAccountSchema = z
  .object({ password: z.string().min(1).max(128).optional(), confirm: z.string().max(20).optional() })
  .refine((v) => v.password || v.confirm, { message: 'Enter your password, or type DELETE' });
export const marketQuery = z.object({
  country: z.string().trim().toUpperCase().refine((c) => Object.prototype.hasOwnProperty.call(MARKETS, c), { message: 'Unsupported country' }).optional(),
});
