import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';

/** Petit cache mémoire pour revenir en arrière instantanément. */
const cache = new Map<string, { data: unknown; at: number }>();
const TTL = 5 * 60 * 1000;

export function clearCache() {
  cache.clear();
}

export function invalidate(prefix: string) {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
}

export function useQuery<T>(key: string | null, fn: () => Promise<T>) {
  const cached = key ? (cache.get(key) as { data: T; at: number } | undefined) : undefined;
  const [data, setData] = useState<T | undefined>(cached?.data);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!cached);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const run = useCallback(
    async (force = false) => {
      if (!key) return;
      const hit = cache.get(key) as { data: T; at: number } | undefined;
      if (hit) setData(hit.data);
      if (hit && !force && Date.now() - hit.at < TTL) {
        setLoading(false);
        return;
      }
      if (!hit) setLoading(true);
      setError(null);
      try {
        const d = await fnRef.current();
        cache.set(key, { data: d, at: Date.now() });
        setData(d);
      } catch (e) {
        setError((e as Error).message || t('error.generic'));
      } finally {
        setLoading(false);
      }
    },
    [key],
  );

  useEffect(() => {
    const hit = key ? (cache.get(key) as { data: T } | undefined) : undefined;
    setData(hit?.data);
    void run();
  }, [key, run]);

  return { data, error, loading, reload: () => run(true) };
}
