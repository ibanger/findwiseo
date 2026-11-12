import { useCallback, useEffect, useState } from 'react';
import { api } from './lib.js';

// Loads an admin API resource and reloads it when its query changes or reload() is called.
export function useData(path, query) {
  const key = JSON.stringify(query || {});
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    api(path, { query: JSON.parse(key) })
      .then((data) => setState({ data, error: '', loading: false }))
      .catch((e) => setState({ data: null, error: e.message, loading: false }));
  }, [path, key]);
  useEffect(load, [load]);
  return { ...state, reload: load };
}
