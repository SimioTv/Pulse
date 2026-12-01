import { useSyncExternalStore } from 'react';

/** Surcharges locales des favoris, pour que le cœur soit cohérent partout immédiatement. */
const overrides = new Map<string, boolean>();
const subs = new Set<() => void>();
let version = 0;

export function setFavoriteOverride(id: string, value: boolean) {
  overrides.set(id, value);
  version++;
  subs.forEach((s) => s());
}

export function isFavorite(id: string, fallback?: boolean) {
  return overrides.has(id) ? overrides.get(id)! : !!fallback;
}

export function useFavorite(id: string | undefined, fallback?: boolean) {
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => version,
  );
  return id ? isFavorite(id, fallback) : false;
}
