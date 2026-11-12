import { withTransaction } from '../db/pool.js';
import { getWishlist, addToWishlist, removeFromWishlist, listAlerts, createAlert, deleteAlert, getPreferences, updatePreferences, listActiveCoupons } from '../services/userDataService.js';
import { recordOfferClick } from '../services/clickService.js';
import { answerShoppingQuestion, assistantStatus as readAssistantStatus } from '../services/assistantService.js';
import { createSupportTicket } from '../services/notificationService.js';

export async function wishlist(req, res) {
  res.json({ items: await getWishlist(req.user.id) });
}

export async function addWishlistItem(req, res) {
  await addToWishlist(req.user.id, req.body.productId);
  res.status(201).json({ ok: true });
}

export async function removeWishlistItem(req, res) {
  await removeFromWishlist(req.user.id, req.params.id);
  res.status(204).end();
}

export async function alerts(req, res) {
  res.json({ alerts: await listAlerts(req.user.id) });
}

export async function addAlert(req, res) {
  const created = await createAlert(req.user.id, req.body.productId, req.body.targetPrice, req.body.currency);
  res.status(201).json(created);
}

export async function removeAlert(req, res) {
  await deleteAlert(req.user.id, req.params.id);
  res.status(204).end();
}

export async function preferences(req, res) {
  res.json({ preferences: await getPreferences(req.user.id) });
}

export async function savePreferences(req, res) {
  res.json({ preferences: await updatePreferences(req.user.id, req.body) });
}

export async function coupons(req, res) {
  res.json({ coupons: await listActiveCoupons() });
}

export async function outboundClick(req, res) {
  const url = await recordOfferClick({
    offerId: req.params.offerId,
    userId: req.user?.id,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json({ url });
}

export async function assistantStatus(req, res) {
  res.json(readAssistantStatus());
}

export async function assistantQuery(req, res) {
  // Returns 501 until a provider is registered. A provider only ever sees database context.
  res.json(await answerShoppingQuestion(req.body));
}

export async function contact(req, res) {
  const ticketId = await createSupportTicket({ ...req.body, userId: req.user?.id ?? null }, withTransaction);
  res.status(202).json({ ok: true, reference: ticketId, message: `Thanks, we received your message. Your reference is #${ticketId}.` });
}
