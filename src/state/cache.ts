import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';

/** Petit cache mémoire pour revenir en arrière instantanément. */
const cache = new Map<string, { data: unknown; at: number }>();
const TTL = 5 * 60 * 1000;

export function clearCache() {
  cache.clear();
}

/** Requêtes affichées en ce moment : rechargées quand leur donnée est invalidée. */
const live = new Map<string, Set<() => void>>();

export function invalidate(prefix: string) {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
}

/** Invalide et recharge tout de suite les écrans qui affichent ces données (après une modification). */
export function refetch(prefix: string) {
  invalidate(prefix);
  for (const [k, fns] of live) if (k.startsWith(prefix)) fns.forEach((fn) => fn());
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
    if (!key) return;
    // Invalidée ailleurs (ajout, retrait, renommage…) : on recharge en gardant l'affichage actuel.
    const again = () => void run(true);
    const set = live.get(key) ?? new Set();
    set.add(again);
    live.set(key, set);
    return () => {
      set.delete(again);
      if (!set.size) live.delete(key);
    };
  }, [key, run]);

  return { data, error, loading, reload: () => run(true) };
}
