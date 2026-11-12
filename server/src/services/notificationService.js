import { query as defaultQuery } from '../db/pool.js';

// Outgoing messages are queued in notification_outbox and delivered by the outbox sender
// (src/services/notifications/outboxSender.js, run by `npm run notifications:send`).
// recipient: explicit address; when absent, the user's current email is used at send time.
export async function queueEmail({ userId = null, recipient = null, subject, body, channel = 'email', kind = null }, run = defaultQuery) {
  const result = await run(
    'INSERT INTO notification_outbox (user_id, recipient, channel, kind, subject, body) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, recipient, channel, kind, subject, body],
  );
  return Number(result.insertId);
}

// Contact-form messages go to CONTACT_INBOX. The sender's address is in the subject and the reply-to header.
export async function queueContactMessage({ name, email, message }, run = defaultQuery) {
  return queueEmail({
    channel: 'contact-form',
    kind: 'contact-form',
    subject: `Contact from ${name} <${email}>`,
    body: message,
  }, run);
}
