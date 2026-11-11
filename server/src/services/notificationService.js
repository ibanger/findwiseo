import { query } from '../db/pool.js';

// Email notification architecture. Messages are queued in notification_outbox.
// A sender (SMTP or a provider) is connected in a later phase, so nothing is delivered yet.
export async function queueEmail({ userId = null, subject, body, channel = 'email' }) {
  const result = await query(
    'INSERT INTO notification_outbox (user_id, channel, subject, body) VALUES (?, ?, ?, ?)',
    [userId, channel, subject, body],
  );
  return Number(result.insertId);
}

export async function queueContactMessage({ name, email, message }) {
  return queueEmail({
    channel: 'contact-form',
    subject: `Contact from ${name} <${email}>`,
    body: message,
  });
}
