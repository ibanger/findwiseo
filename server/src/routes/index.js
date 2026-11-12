import express, { Router } from 'express';
import * as affiliate from '../controllers/affiliateController.js';
import * as googleAuth from '../controllers/googleAuthController.js';
import * as auth from '../controllers/authController.js';
import * as products from '../controllers/productController.js';
import * as user from '../controllers/userController.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter, loginAccountLimiter, assistantBurstLimiter, assistantDailyLimiter, contactLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { issueCsrfToken } from '../middleware/csrf.js';
import { checkDatabase } from '../db/pool.js';
import { readiness } from '../services/health.js';
import * as s from '../validation/schemas.js';
import adminRoutes from './admin.js';

const router = Router();

// Express 4 does not catch rejected promises from async handlers, so wrap them.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Liveness: the process answers and the database responds. For uptime monitors.
router.get('/health', wrap(async (req, res) => {
  await checkDatabase();
  res.set('Cache-Control', 'no-store').json({ status: 'ok', database: 'ok' });
}));

// Readiness: also checks that every migration file has been applied. 503 when not ready, e.g. mid-deploy.
router.get('/health/ready', wrap(async (req, res) => {
  const status = await readiness();
  res.status(status.ready ? 200 : 503).set('Cache-Control', 'no-store').json(status);
}));

router.get('/csrf', (req, res) => {
  res.json({ csrfToken: issueCsrfToken(req, res) });
});

// Auth
router.post('/auth/register', authLimiter, validate(s.registerSchema), wrap(auth.register));
router.post('/auth/login', authLimiter, validate(s.loginSchema), loginAccountLimiter, wrap(auth.login));
router.post('/auth/logout', auth.logout);
router.get('/auth/me', wrap(auth.me));
router.patch('/auth/profile', requireAuth, auth.validateUpdateProfile, wrap(auth.updateProfile));
// Google Sign-In (GET only: browser navigations; the signed state cookie protects the callback)
router.get('/auth/providers', googleAuth.providers);
router.get('/auth/google', authLimiter, googleAuth.start);
router.get('/auth/google/callback', authLimiter, wrap(googleAuth.callback));
router.post('/auth/verify-email', authLimiter, validate(s.verifyEmailSchema), wrap(auth.verifyEmail));
router.post('/auth/resend-verification', requireAuth, authLimiter, wrap(auth.resendVerification));
router.post('/auth/forgot-password', authLimiter, validate(s.forgotPasswordSchema), wrap(auth.forgotPassword));
router.post('/auth/reset-password', authLimiter, validate(s.resetPasswordSchema), wrap(auth.resetPassword));

// Account data rights
router.get('/account/export', requireAuth, wrap(auth.exportData));
router.delete('/account', requireAuth, authLimiter, validate(s.deleteAccountSchema), wrap(auth.deleteAccount));
router.post('/notifications/unsubscribe', authLimiter, validate(s.unsubscribeSchema), wrap(auth.unsubscribe));

// Catalogue
router.get('/products/search', validate(s.productSearchSchema, 'query'), wrap(products.search));
router.get('/products/suggest', validate(s.suggestSchema, 'query'), wrap(products.suggest));
router.get('/products/compare', validate(s.compareSchema, 'query'), wrap(products.compare));
router.get('/products/:slug', validate(s.slugParam, 'params'), validate(s.marketQuery, 'query'), wrap(products.getBySlug));
router.get('/products/:slug/price-history', validate(s.slugParam, 'params'), validate(s.priceHistoryQuery, 'query'), wrap(products.priceHistory));
router.get('/categories', wrap(products.categories));
router.get('/brands', wrap(products.brands));
router.get('/retailers', wrap(products.retailers));
router.get('/markets', wrap(products.markets));
router.get('/rates', wrap(products.rates));
router.get('/deals', wrap(user.coupons));

// Outbound click tracking (records the click, returns the URL to open)
router.get('/offers/:offerId/out', validate(s.offerIdParam, 'params'), wrap(user.outboundClick));

// Affiliate network postbacks (server to server; shared-secret auth; CSRF-exempt by path)
const postbackBody = express.urlencoded({ extended: false, limit: '10kb' });
router.post('/webhooks/cuelinks/transactions', postbackBody, wrap(affiliate.cuelinksTransactionPostback));
router.get('/webhooks/cuelinks/transactions', wrap(affiliate.cuelinksTransactionPostback));

// Authenticated user data
router.get('/wishlist', requireAuth, wrap(user.wishlist));
router.post('/wishlist', requireAuth, validate(s.wishlistAddSchema), wrap(user.addWishlistItem));
router.delete('/wishlist/:id', requireAuth, validate(s.productIdParam, 'params'), wrap(user.removeWishlistItem));

router.get('/alerts', requireAuth, wrap(user.alerts));
router.post('/alerts', requireAuth, validate(s.alertCreateSchema), wrap(user.addAlert));
router.delete('/alerts/:id', requireAuth, validate(s.productIdParam, 'params'), wrap(user.removeAlert));

router.get('/preferences', requireAuth, wrap(user.preferences));
router.put('/preferences', requireAuth, validate(s.preferencesSchema), wrap(user.savePreferences));

// Assistant (not connected yet) and contact form
router.get('/assistant/status', wrap(user.assistantStatus));
router.post('/assistant/query', assistantBurstLimiter, assistantDailyLimiter, validate(s.assistantQuerySchema), wrap(user.assistantQuery));
router.post('/contact', contactLimiter, validate(s.contactSchema), wrap(user.contact));

// Admin panel API (separate sign-in, role-based permissions, audit log). See routes/admin.js.
router.use('/admin', adminRoutes);

export default router;
