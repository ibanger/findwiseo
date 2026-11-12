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

const TOPIC_LABELS = {
  general: 'General', partnership: 'Partnership', privacy: 'Privacy request', grievance: 'Grievance', legal: 'Legal notice',
};

// Contact-form messages go to CONTACT_INBOX. The sender's address is in the subject and the reply-to header.
export async function queueContactMessage({ name, email, message, topic = 'general', ticketId = null }, run = defaultQuery) {
  const label = TOPIC_LABELS[topic] || TOPIC_LABELS.general;
  return queueEmail({
    channel: 'contact-form',
    kind: 'contact-form',
    subject: `${ticketId ? `[#${ticketId}] ` : ''}${label}: contact from ${name} <${email}>`,
    body: message,
  }, run);
}

// Stores the message as a support ticket (tracked in the admin panel) and queues the inbox email, together.
export async function createSupportTicket({ name, email, message, topic = 'general', userId = null }, transaction) {
  return transaction(async ({ query: run }) => {
    const result = await run(
      'INSERT INTO support_tickets (topic, name, email, message, user_id) VALUES (?, ?, ?, ?, ?)',
      [topic, name, email, message, userId],
    );
    const ticketId = Number(result.insertId);
    await queueContactMessage({ name, email, message, topic, ticketId }, run);
    return ticketId;
  });
}
