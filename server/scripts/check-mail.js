// Checks the SMTP settings in server/.env by connecting and logging in to the mail server.
// It sends NO email. Nothing secret is printed: only the host, port, TLS mode, sender and the result.
//
//   npm run check:mail
//
// With Resend this contacts smtp.resend.com (free; it does not count towards the sending quota because nothing is sent).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run() {
  let env;
  try {
    ({ env } = await import('../src/config/env.js'));
  } catch (error) {
    console.error(`Configuration error: ${error.message}`);
    return 1;
  }
  const m = env.mail;
  console.log(`transport: ${m.transport}`);
  if (m.transport !== 'smtp') {
    console.log('MAIL_TRANSPORT is not smtp, so there is no mail server to check.');
    return 0;
  }
  const missing = [['SMTP_HOST', m.smtp.host], ['SMTP_USER', m.smtp.user], ['SMTP_PASSWORD', m.smtp.password], ['MAIL_FROM', m.from]]
    .filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) {
    console.error(`Not set in server/.env: ${missing.join(', ')}`);
    return 1;
  }
  console.log(`server: ${m.smtp.host}:${m.smtp.port} (${m.smtp.secure ? 'TLS from the start' : 'STARTTLS'}), user: ${m.smtp.user}, password: set (hidden)`);
  console.log(`sender (MAIL_FROM): ${m.from}`);
  const { default: nodemailer } = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: m.smtp.host,
    port: m.smtp.port,
    secure: m.smtp.secure,
    auth: { user: m.smtp.user, pass: m.smtp.password },
    connectionTimeout: 15_000,
  });
  try {
    await transport.verify(); // connects, negotiates TLS and logs in; sends nothing
    console.log('result: OK, connected and logged in. No email was sent.');
    console.log('Note: the sender domain must also be verified in Resend, or sending will be refused. This check cannot see that.');
    return 0;
  } catch (error) {
    // Error codes and server replies from nodemailer do not contain the password.
    console.error(`result: FAILED (${error.code || 'error'}${error.responseCode ? `, SMTP ${error.responseCode}` : ''}): ${String(error.response || error.message).slice(0, 200)}`);
    return 1;
  } finally {
    transport.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  run().then((code) => process.exit(code));
}
