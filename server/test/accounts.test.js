// Phase 6: account security, notifications and exchange-rate helpers. No database: the session store is replaced
// by a stub, and the ECB parser is tested on the document structure verified on 2026-11-11.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { hashToken, unsubscribeSignature, verifyUnsubscribeSignature, unsubscribeUrl } from '../src/services/account/tokens.js';
import { optionalAuth, signSession, sessionStore, AUTH_COOKIE } from '../src/middleware/auth.js';
import { parseEcbDaily, convertMinor, MAX_RATE_AGE_DAYS } from '../src/services/rates/ecbRates.js';
import { createTransport } from '../src/services/notifications/mailer.js';
import { verifyEmailMessage, passwordResetMessage, priceAlertMessage } from '../src/services/notifications/templates.js';
import { resetPasswordSchema, unsubscribeSchema, preferencesSchema, alertCreateSchema, productSearchSchema } from '../src/validation/schemas.js';
import { clientUser } from '../src/services/authService.js';
import { env } from '../src/config/env.js';

const ECB_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
	<gesmes:subject>Reference rates</gesmes:subject>
	<gesmes:Sender><gesmes:name>European Central Bank</gesmes:name></gesmes:Sender>
	<Cube>
		<Cube time='2026-11-11'>
			<Cube currency='USD' rate='1.1127'/>
			<Cube currency='JPY' rate='177.18'/>
			<Cube currency='GBP' rate='0.83618'/>
			<Cube currency='INR' rate='104.2540'/>
			<Cube currency='CHF' rate='0.9301'/>
		</Cube>
	</Cube>
</gesmes:Envelope>`;

async function runAuth(token, version) {
  const original = sessionStore.currentVersion;
  sessionStore.currentVersion = async () => version;
  try {
    const req = { cookies: token ? { [AUTH_COOKIE]: token } : {} };
    let error;
    await optionalAuth(req, {}, (e) => { error = e; });
    return { user: req.user, error };
  } finally {
    sessionStore.currentVersion = original;
  }
}

test('a session is accepted only while its version matches the account', async () => {
  const token = signSession({ id: 7, email: 'person@example.com', sessionVersion: 2 });
  assert.equal(jwt.decode(token).sv, 2);
  assert.deepEqual((await runAuth(token, 2)).user, { id: 7, email: 'person@example.com' });
  assert.equal((await runAuth(token, 3)).user, undefined, 'after a password reset (version raised) the old session is refused');
  assert.equal((await runAuth(token, null)).user, undefined, 'a deleted account has no sessions');
  assert.equal((await runAuth('not-a-jwt', 2)).user, undefined);
});

test('the browser never receives the session version', () => {
  assert.deepEqual(clientUser({ id: 1, email: 'a@b.co', displayName: 'A', emailVerified: true, sessionVersion: 4 }), { id: 1, email: 'a@b.co', displayName: 'A', emailVerified: true });
});

test('one-time tokens are stored only as SHA-256 hashes', () => {
  assert.match(hashToken('abc'), /^[a-f0-9]{64}$/);
  assert.notEqual(hashToken('abc'), 'abc');
});

test('unsubscribe links are signed per user and cannot be forged or reused for another user', () => {
  const sig = unsubscribeSignature(42);
  assert.equal(verifyUnsubscribeSignature(42, sig), true);
  assert.equal(verifyUnsubscribeSignature('42', sig), true);
  assert.equal(verifyUnsubscribeSignature(43, sig), false);
  assert.equal(verifyUnsubscribeSignature(42, `${sig.slice(0, -1)}A`), false);
  assert.equal(verifyUnsubscribeSignature(42, 'short'), false);
  assert.equal(unsubscribeUrl(42), `${env.appUrl}/unsubscribe?u=42&t=${sig}`);
});

test('the ECB daily document is parsed into per-EUR rates with its date', () => {
  const { date, rates } = parseEcbDaily(ECB_SAMPLE);
  assert.equal(date, '2026-11-11');
  assert.equal(rates.INR, 104.254);
  assert.equal(rates.USD, 1.1127);
  assert.throws(() => parseEcbDaily('<html>error page</html>'), /Not an ECB/);
  assert.throws(() => parseEcbDaily('<eurofxref><Cube time="2026-11-11"></Cube></eurofxref>'), /too few rates/);
  assert.equal(MAX_RATE_AGE_DAYS, 7);
});

test('server-side conversion matches the client estimate rule', () => {
  const rates = { EUR: 1, INR: 104.254, USD: 1.1127 };
  assert.equal(convertMinor(10425400, 'INR', 'USD', rates), 111270);
  assert.equal(convertMinor(100, 'INR', 'JPY', rates), null);
});

test('mail transports: disabled sends nothing; log prints for development', async () => {
  assert.equal(createTransport({ ...env.mail, transport: 'disabled' }), null);
  const log = createTransport({ ...env.mail, transport: 'log' });
  const lines = [];
  const original = console.log;
  console.log = (line) => lines.push(line);
  try {
    await log.send({ to: 'person@example.com', subject: 'Hi', text: 'Body' });
  } finally {
    console.log = original;
  }
  assert.match(lines.join('\n'), /to=person@example.com subject="Hi"/);
  assert.equal(createTransport({ ...env.mail, transport: 'smtp', smtp: { host: 'smtp.example.invalid', port: 587 } }).name, 'smtp');
});

test('emails link to the site and carry only the figures given to them', () => {
  const verify = verifyEmailMessage({ displayName: 'Asha', token: 'tok en' });
  assert.match(verify.body, new RegExp(`${env.appUrl}/verify-email\\?token=tok%20en`));
  assert.match(passwordResetMessage({ displayName: 'Asha', token: 't' }).body, /works for 1 hour/);
  const alert = priceAlertMessage({
    displayName: 'Asha', productName: 'Kettle', productSlug: 'kettle', priceCents: 129900, currency: 'INR', targetCents: 130000,
    retailerName: 'Shop One', checkedAt: '2026-11-11T10:00:00Z', unsubscribeLink: 'https://x.invalid/u',
  });
  assert.match(alert.subject, /Kettle is now ₹1,299\.00/);
  assert.match(alert.body, /target of ₹1,300\.00/);
  assert.match(alert.body, /Stop price alert emails: https:\/\/x\.invalid\/u/);
});

test('account request schemas enforce the same password rules and supported markets', () => {
  assert.equal(resetPasswordSchema.safeParse({ token: 'x'.repeat(43), password: 'short' }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ token: 'x'.repeat(43), password: 'p'.repeat(73) }).success, false, 'over 72 bytes');
  assert.equal(resetPasswordSchema.safeParse({ token: 'x'.repeat(43), password: 'long-enough-1' }).success, true);
  assert.equal(unsubscribeSchema.parse({ u: '42', t: 'x'.repeat(43) }).u, 42);
  assert.equal(preferencesSchema.safeParse({ country: 'ZZ' }).success, false);
  assert.equal(preferencesSchema.parse({ country: 'us' }).country, 'US');
  assert.equal(alertCreateSchema.parse({ productId: 1, targetPrice: 100, currency: 'usd' }).currency, 'USD');
  assert.equal(productSearchSchema.parse({ country: 'gb' }).country, 'GB');
});
