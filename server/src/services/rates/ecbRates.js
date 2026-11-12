import { query as defaultQuery } from '../../db/pool.js';

// European Central Bank euro foreign exchange reference rates (daily XML), verified 2026-11-11:
//   https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml
//   <Cube><Cube time='YYYY-MM-DD'><Cube currency='USD' rate='1.1127'/>...</Cube></Cube>
//   All currencies are quoted against the euro: rate = units of the currency per 1 EUR.
//   "The reference rates are published for information purposes only. Using the rates for transaction purposes is
//   strongly discouraged." So findwiseo uses them only for clearly labelled estimates, never for stored prices,
//   ranking or price alerts.
export const ECB_DAILY_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
export const ECB_SOURCE = 'ECB';
// Estimates are shown only while the latest published rate is at most this many days old.
export const MAX_RATE_AGE_DAYS = 7;

// Returns { date, rates: { USD: 1.1127, ... } } or throws if the document is not the expected shape.
export function parseEcbDaily(xml) {
  const text = String(xml);
  if (!text.includes('eurofxref')) throw new Error('Not an ECB euro reference rates document');
  const date = /<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]\s*>/.exec(text)?.[1];
  if (!date) throw new Error('ECB document has no rate date');
  const rates = {};
  for (const m of text.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]\s*\/>/g)) {
    const rate = Number(m[2]);
    if (Number.isFinite(rate) && rate > 0) rates[m[1]] = rate;
  }
  if (Object.keys(rates).length < 5) throw new Error('ECB document has too few rates');
  return { date, rates };
}

export async function fetchEcbDaily(fetchImpl = fetch) {
  const res = await fetchImpl(ECB_DAILY_URL, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/xml, text/xml' } });
  if (!res.ok) throw new Error(`ECB request failed with HTTP ${res.status}`);
  return parseEcbDaily(await res.text());
}

export async function storeRates({ date, rates }, run = defaultQuery) {
  let stored = 0;
  for (const [currency, rate] of Object.entries(rates)) {
    await run(
      `INSERT INTO exchange_rates (currency, rate_date, per_eur, source) VALUES (?, ?, ?, ?) AS new
       ON DUPLICATE KEY UPDATE per_eur = new.per_eur, fetched_at = CURRENT_TIMESTAMP`,
      [currency, date, rate, ECB_SOURCE],
    );
    stored += 1;
  }
  return stored;
}

// Latest published rates for the given currencies, with EUR = 1. Returns null when no rate is recent enough.
export async function latestRates(currencies, run = defaultQuery) {
  const [latest] = await run('SELECT MAX(rate_date) AS d FROM exchange_rates WHERE source = ?', [ECB_SOURCE]);
  if (!latest?.d) return null;
  const rows = await run(
    `SELECT currency, per_eur, rate_date, DATEDIFF(CURDATE(), rate_date) AS age_days
     FROM exchange_rates WHERE source = ? AND rate_date = ?`,
    [ECB_SOURCE, latest.d],
  );
  if (!rows.length || Number(rows[0].age_days) > MAX_RATE_AGE_DAYS) return null;
  const rates = { EUR: 1 };
  for (const r of rows) if (!currencies || currencies.includes(r.currency)) rates[r.currency] = Number(r.per_eur);
  const d = rows[0].rate_date;
  return {
    base: 'EUR',
    date: d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10),
    source: 'European Central Bank euro foreign exchange reference rates',
    sourceUrl: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
    notice: 'Reference rates published for information only. Converted amounts are estimates, not prices.',
    rates,
  };
}

// Converts integer minor units between two currencies using per-EUR rates. Returns null when a rate is missing.
export function convertMinor(amountMinor, from, to, rates) {
  if (from === to) return amountMinor;
  if (!rates?.[from] || !rates?.[to]) return null;
  return Math.round((amountMinor / rates[from]) * rates[to]);
}
