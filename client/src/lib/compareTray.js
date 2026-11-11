// Products chosen for comparison, kept in this browser only. Up to 4, as the compare API allows.
// Storage can be unavailable (private mode, blocked site data), so every access is guarded and the tray
// falls back to memory for the current page session.
export const MAX_COMPARE = 4;
const KEY = 'findwiseo.compare.v1';
const EVENT = 'findwiseo:compare-changed';
let memory = [];

function read() {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id) => Number.isInteger(id) && id > 0).slice(0, MAX_COMPARE) : [];
  } catch {
    return memory;
  }
}

function write(ids) {
  memory = ids;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // Storage unavailable: the in-memory copy still works for this page session.
  }
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // No window (tests).
  }
}

export function getCompareIds() {
  return read();
}

// Returns { ok: true } or { ok: false, reason }.
export function addToCompare(id) {
  const ids = read();
  if (ids.includes(id)) return { ok: false, reason: 'This product is already in your comparison.' };
  if (ids.length >= MAX_COMPARE) return { ok: false, reason: `You can compare up to ${MAX_COMPARE} products. Remove one first.` };
  write([...ids, id]);
  return { ok: true };
}

export function removeFromCompare(id) {
  write(read().filter((x) => x !== id));
}

export function setCompareIds(ids) {
  write([...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0).slice(0, MAX_COMPARE));
}

export function onCompareChange(listener) {
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}
