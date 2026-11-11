import { AUTH_COOKIE, sessionCookieOptions, signSession } from '../middleware/auth.js';
import { registerUser, authenticateUser, getUserById, updateDisplayName } from '../services/authService.js';
import { unauthorized, badRequest } from '../utils/httpError.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
});

export async function register(req, res) {
  const user = await registerUser(req.body);
  const token = signSession(user);
  res.cookie(AUTH_COOKIE, token, sessionCookieOptions());
  res.status(201).json({ user });
}

export async function login(req, res) {
  const user = await authenticateUser(req.body);
  const token = signSession(user);
  res.cookie(AUTH_COOKIE, token, sessionCookieOptions());
  res.json({ user });
}

export function logout(req, res) {
  res.clearCookie(AUTH_COOKIE, { path: '/' });
  res.status(204).end();
}

export async function me(req, res) {
  if (!req.user) return res.json({ user: null });
  const user = await getUserById(req.user.id);
  return res.json({ user });
}

export async function updateProfile(req, res) {
  if (!req.user) throw unauthorized();
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) throw badRequest('Validation failed');
  const user = await updateDisplayName(req.user.id, parsed.data.displayName);
  res.json({ user });
}

export const validateUpdateProfile = validate(updateProfileSchema);
