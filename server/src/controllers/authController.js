import { AUTH_COOKIE, sessionCookieOptions, signSession } from '../middleware/auth.js';
import { registerUser, authenticateUser, getUserById, updateDisplayName, clientUser } from '../services/authService.js';
import {
  sendVerificationEmail, verifyEmail as verifyEmailToken, requestPasswordReset, resetPassword as resetPasswordWithToken,
  unsubscribeFromAlerts, exportAccountData, deleteAccount as deleteAccountForUser,
} from '../services/account/accountService.js';
import { unauthorized, badRequest } from '../utils/httpError.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
});

export async function register(req, res) {
  const user = await registerUser(req.body);
  await sendVerificationEmail(user.id);
  res.cookie(AUTH_COOKIE, signSession(user), sessionCookieOptions());
  res.status(201).json({ user: clientUser(user) });
}

export async function login(req, res) {
  const user = await authenticateUser(req.body);
  res.cookie(AUTH_COOKIE, signSession(user), sessionCookieOptions());
  res.json({ user: clientUser(user) });
}

export function logout(req, res) {
  res.clearCookie(AUTH_COOKIE, { path: '/' });
  res.status(204).end();
}

export async function me(req, res) {
  if (!req.user) return res.json({ user: null });
  return res.json({ user: clientUser(await getUserById(req.user.id)) });
}

export async function updateProfile(req, res) {
  if (!req.user) throw unauthorized();
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) throw badRequest('Validation failed');
  const user = await updateDisplayName(req.user.id, parsed.data.displayName);
  res.json({ user: clientUser(user) });
}

export const validateUpdateProfile = validate(updateProfileSchema);

export async function verifyEmail(req, res) {
  await verifyEmailToken(req.body.token);
  res.json({ ok: true });
}

export async function resendVerification(req, res) {
  const sent = await sendVerificationEmail(req.user.id);
  res.status(202).json({ ok: true, alreadyVerified: !sent });
}

export async function forgotPassword(req, res) {
  await requestPasswordReset(req.body.email);
  // Same answer whether or not the address has an account.
  res.status(202).json({ ok: true, message: 'If an account uses that email, a reset link is on its way.' });
}

export async function resetPassword(req, res) {
  await resetPasswordWithToken(req.body.token, req.body.password);
  // Every session was signed out; clear this browser's cookie too.
  res.clearCookie(AUTH_COOKIE, { path: '/' });
  res.json({ ok: true });
}

export async function unsubscribe(req, res) {
  await unsubscribeFromAlerts(req.body.u, req.body.t);
  res.json({ ok: true });
}

export async function exportData(req, res) {
  const data = await exportAccountData(req.user.id);
  res.set('Content-Disposition', 'attachment; filename="findwiseo-account-data.json"');
  res.set('Cache-Control', 'no-store');
  res.json(data);
}

export async function deleteAccount(req, res) {
  await deleteAccountForUser(req.user.id, req.body.password, { confirm: req.body.confirm, sessionIssuedAt: req.user.issuedAt });
  res.clearCookie(AUTH_COOKIE, { path: '/' });
  res.status(204).end();
}
