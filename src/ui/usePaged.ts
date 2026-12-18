import { useCallback, useEffect, useRef, useState } from 'react';

/** Liste chargée page par page quand on approche du bas (défilement « infini »). */
export function usePaged<T>(
  key: string,
  fetchPage: (start: number) => Promise<{ items: T[]; total: number }>,
  /** Zone qui défile (la page par défaut ; une feuille, par exemple). */
  root: () => Element | null = () => document.querySelector('.content'),
) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyRef = useRef(key);
  const inFlight = useRef<string | null>(null);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const rootRef = useRef(root);
  rootRef.current = root;

  const loadMore = useCallback(async () => {
    const k = keyRef.current;
    if (inFlight.current === k) return;
    if (total !== null && items.length >= total) return;
    inFlight.current = k;
    setLoading(true);
    try {
      const r = await fetchRef.current(items.length);
      if (k !== keyRef.current) return;
      setItems((prev) => [...prev, ...r.items]);
      setTotal(r.total);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (inFlight.current === k) inFlight.current = null;
      if (k === keyRef.current) setLoading(false);
    }
  }, [items.length, total]);

  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    inFlight.current = null;
    setItems([]);
    setTotal(null);
    setError(null);
    setLoading(false);
  }, [key]);

  useEffect(() => {
    if (total === null && items.length === 0 && !loading && !error) void loadMore();
  }, [total, items.length, loading, error, loadMore]);

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) void loadMore();
      },
      { root: rootRef.current(), rootMargin: '600px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  return { items, total, loading, error, sentinel, retry: loadMore };
}
