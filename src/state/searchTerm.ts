import { useSyncExternalStore } from 'react';

/** Texte recherché, partagé par la page Recherche et le champ de la barre du haut (Windows). */
let term = '';
const subs = new Set<() => void>();

export function getSearchTerm() {
  return term;
}

export function setSearchTerm(v: string) {
  if (v === term) return;
  term = v;
  subs.forEach((s) => s());
}

export function useSearchTerm() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => term,
  );
}
