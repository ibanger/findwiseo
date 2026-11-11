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

// Prices are stored as integer minor units (paise for INR). Launch currency is INR.
export const formatPrice = (cents, currency = 'INR') => {
  if (cents === null || cents === undefined) return 'Price unavailable';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
};
