import { useCallback, useEffect, useRef, useState } from 'react';

/** Liste chargée page par page quand on approche du bas (défilement « infini »). */
export function usePaged<T>(
  key: string,
  /** `fetched` : éléments reçus du serveur quand la page en a retiré (filtre) ; sert à demander la suite. */
  fetchPage: (start: number) => Promise<{ items: T[]; total: number; fetched?: number }>,
  /** Zone qui défile (la page par défaut ; une feuille, par exemple). */
  root: () => Element | null = () => document.querySelector('.content'),
) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Rang côté serveur de la prochaine page (≠ nombre affiché quand des éléments sont filtrés).
  const [offset, setOffset] = useState(0);
  const keyRef = useRef(key);
  const inFlight = useRef<string | null>(null);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const rootRef = useRef(root);
  rootRef.current = root;

  const loadMore = useCallback(async () => {
    const k = keyRef.current;
    if (inFlight.current === k) return;
    if (total !== null && offset >= total) return;
    inFlight.current = k;
    setLoading(true);
    try {
      const r = await fetchRef.current(offset);
      if (k !== keyRef.current) return;
      setItems((prev) => [...prev, ...r.items]);
      // Page vide : le serveur n'a plus rien, même si son total dit le contraire.
      const got = r.fetched ?? r.items.length;
      setOffset(got ? offset + got : r.total);
      setTotal(r.total);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (inFlight.current === k) inFlight.current = null;
      if (k === keyRef.current) setLoading(false);
    }
  }, [offset, total]);

  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    inFlight.current = null;
    setItems([]);
    setOffset(0);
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
