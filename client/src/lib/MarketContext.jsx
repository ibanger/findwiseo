import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './AuthContext.jsx';
import { DEFAULT_COUNTRY } from './currency.js';

// Shopper's market (country) and optional display currency for estimates.
// Signed-in shoppers keep these in their account preferences; others in this browser only (if storage works).
const MarketContext = createContext(null);
const KEY = 'findwiseo.market.v1';

function readLocal() {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}
function writeLocal(value) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage unavailable: the choice lasts for this page session.
  }
}

export function MarketProvider({ children }) {
  const { user } = useAuth();
  const local = readLocal();
  const [markets, setMarkets] = useState([{ code: DEFAULT_COUNTRY, name: 'India', currency: 'INR' }]);
  const [country, setCountryState] = useState(local?.country || DEFAULT_COUNTRY);
  const [displayCurrency, setDisplayCurrencyState] = useState(local?.displayCurrency || null);
  const [rates, setRates] = useState(null);

  useEffect(() => {
    api('/api/markets').then((d) => setMarkets(d.markets)).catch(() => {});
    api('/api/rates').then((d) => setRates(d.rates)).catch(() => setRates(null));
  }, []);

  // A signed-in shopper's saved preferences win over this browser's.
  useEffect(() => {
    if (!user) return;
    api('/api/preferences')
      .then(({ preferences }) => {
        if (preferences.country) setCountryState(preferences.country);
        if (preferences.currency) setDisplayCurrencyState(preferences.currency);
      })
      .catch(() => {});
  }, [user]);

  const save = useCallback((next) => {
    writeLocal(next);
    if (user) api('/api/preferences', { method: 'PUT', body: { country: next.country, currency: next.displayCurrency || undefined } }).catch(() => {});
  }, [user]);

  const market = markets.find((m) => m.code === country) || markets[0];
  const value = useMemo(() => ({
    markets,
    country: market.code,
    currency: market.currency,
    displayCurrency: displayCurrency || market.currency,
    rates,
    setCountry: (code) => {
      setCountryState(code);
      save({ country: code, displayCurrency });
    },
    setDisplayCurrency: (code) => {
      setDisplayCurrencyState(code);
      save({ country: market.code, displayCurrency: code });
    },
  }), [markets, market, displayCurrency, rates, save]);

  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>;
}

export function useMarket() {
  const ctx = useContext(MarketContext);
  if (!ctx) throw new Error('useMarket must be used inside MarketProvider');
  return ctx;
}
