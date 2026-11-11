import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

// Email transports.
// - smtp: any provider's SMTP service (SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD).
// - log: development only. Prints the message to the console, including one-time links, so flows can be tried
//        locally. Refused in production by config/env.js.
// - disabled: nothing is sent; messages stay queued.
// A transport is { name, send({ to, subject, text, replyTo }) -> Promise<void> }.

export function createTransport(settings = env.mail) {
  if (settings.transport === 'disabled') return null;
  if (settings.transport === 'log') {
    return {
      name: 'log',
      async send({ to, subject, text }) {
        console.log(`[mail:log] to=${to} subject=${JSON.stringify(subject)}\n${text}\n[mail:log] end`);
      },
    };
  }
  const smtp = nodemailer.createTransport({
    host: settings.smtp.host,
    port: settings.smtp.port,
    secure: settings.smtp.secure,
    auth: settings.smtp.user ? { user: settings.smtp.user, pass: settings.smtp.password } : undefined,
  });
  return {
    name: 'smtp',
    async send({ to, subject, text, replyTo }) {
      await smtp.sendMail({ from: settings.from, to, subject, text, replyTo });
    },
  };
}
