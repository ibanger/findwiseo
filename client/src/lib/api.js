// Thin fetch wrapper: sends cookies, fetches and echoes the CSRF token for state-changing requests.
let csrfToken = null;

async function ensureCsrf() {
  if (csrfToken) return csrfToken;
  const res = await fetch('/api/csrf', { credentials: 'include' });
  if (!res.ok) throw new Error('Could not start a secure session. Please reload the page.');
  const data = await res.json();
  csrfToken = data.csrfToken;
  return csrfToken;
}

export async function api(path, { method = 'GET', body, query } = {}) {
  const url = new URL(path, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    });
  }

  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['X-CSRF-Token'] = await ensureCsrf();

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Network error. Check your connection and try again.');
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 && /CSRF/i.test(data?.error?.message || '')) {
    // The token went stale (for example after the cookie expired). Fetch a new one on the next call.
    csrfToken = null;
  }
  if (!res.ok) {
    const error = new Error(data?.error?.message || `Request failed (${res.status})`);
    error.status = res.status;
    error.details = data?.error?.details;
    throw error;
  }
  return data;
}

// Launch market currency. The server uses the same default (DEFAULT_CURRENCY=INR) for listing prices.
export const MARKET_CURRENCY = 'INR';

// Each currency is shown with the conventions of its home market (for example 1,23,456.00 for INR).
const CURRENCY_LOCALES = { INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', EUR: 'en-IE' };

// Prices are stored as integer minor units (paise for INR). Always pass the currency the price was stored in.
export const formatPrice = (cents, currency = MARKET_CURRENCY) => {
  if (cents === null || cents === undefined) return 'Price unavailable';
  const locale = CURRENCY_LOCALES[currency] || 'en-IN';
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
};

// Converts a price typed by the user (for example "1299.50") to integer minor units, or null if it is not valid.
// String arithmetic only, so 0.1 + 0.2 style rounding never changes the amount.
export const toMinorUnits = (input) => {
  const match = /^\s*(\d{1,8})(?:\.(\d{1,2}))?\s*$/.exec(String(input ?? ''));
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return minor > 0 ? minor : null;
};

// "Checked 3 hours ago" style text for when a price was last confirmed by an import or feed sync.
export const formatCheckedAt = (value, now = Date.now()) => {
  const t = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(t)) return 'Not recorded';
  const minutes = Math.max(0, Math.round((now - t) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
};

// Short label such as "INR" or "₹" for form fields.
export const currencySymbol = (currency = MARKET_CURRENCY) => {
  const part = new Intl.NumberFormat(CURRENCY_LOCALES[currency] || 'en-IN', { style: 'currency', currency })
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part ? part.value : currency;
};
