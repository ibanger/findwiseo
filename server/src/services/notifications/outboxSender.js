import { query as defaultQuery } from '../../db/pool.js';
import { env } from '../../config/env.js';

// Delivers queued messages. Each message is claimed first (next_attempt_at is pushed 10 minutes ahead), so two
// sender runs never send the same message. Failures are retried with backoff: 5, 10, 20, 40 minutes; after
// MAX_ATTEMPTS the message is marked failed. Error text is stored without credentials (transport errors carry none).
export const MAX_ATTEMPTS = 5;

export async function sendDueMessages({ transport, run = defaultQuery, limit = 50, contactInbox = env.mail.contactInbox } = {}) {
  const summary = { sent: 0, failed: 0, retried: 0, skipped: 0 };
  if (!transport) return { ...summary, disabled: true };

  const due = await run(
    `SELECT o.id, o.user_id, o.recipient, o.channel, o.kind, o.subject, o.body, o.attempts, u.email AS user_email
     FROM notification_outbox o
     LEFT JOIN users u ON u.id = o.user_id
     WHERE o.status = 'pending' AND (o.next_attempt_at IS NULL OR o.next_attempt_at <= NOW())
     ORDER BY o.id ASC
     LIMIT ?`,
    [limit],
  );

  for (const m of due) {
    const claimed = await run(
      `UPDATE notification_outbox SET next_attempt_at = NOW() + INTERVAL 10 MINUTE
       WHERE id = ? AND status = 'pending' AND (next_attempt_at IS NULL OR next_attempt_at <= NOW())`,
      [m.id],
    );
    if (Number(claimed.affectedRows) !== 1) {
      summary.skipped += 1;
      continue;
    }

    const isContact = m.channel === 'contact-form';
    const to = m.recipient || (isContact ? contactInbox : m.user_email);
    if (!to) {
      await run("UPDATE notification_outbox SET status = 'failed', last_error = ? WHERE id = ?", [isContact ? 'CONTACT_INBOX is not set' : 'no recipient (account deleted?)', m.id]);
      summary.failed += 1;
      continue;
    }
    const replyTo = isContact ? /<([^<>@\s]+@[^<>\s]+)>$/.exec(m.subject)?.[1] : undefined;

    try {
      await transport.send({ to, subject: m.subject, text: m.body, replyTo });
      await run("UPDATE notification_outbox SET status = 'sent', sent_at = NOW(), attempts = attempts + 1, last_error = NULL WHERE id = ?", [m.id]);
      summary.sent += 1;
    } catch (error) {
      const attempts = Number(m.attempts) + 1;
      const message = String(error?.message || 'send failed').slice(0, 500);
      if (attempts >= MAX_ATTEMPTS) {
        await run("UPDATE notification_outbox SET status = 'failed', attempts = ?, last_error = ? WHERE id = ?", [attempts, message, m.id]);
        summary.failed += 1;
      } else {
        await run(
          'UPDATE notification_outbox SET attempts = ?, last_error = ?, next_attempt_at = NOW() + INTERVAL ? MINUTE WHERE id = ?',
          [attempts, message, 5 * 2 ** (attempts - 1), m.id],
        );
        summary.retried += 1;
      }
    }
  }
  return summary;
}
