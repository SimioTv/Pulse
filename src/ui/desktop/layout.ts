import { useSyncExternalStore } from 'react';
import { isDesktop } from '../../platform/desktop';

/**
 * Disposition « bureau » (colonne de gauche, barre de lecture en bas, panneau à droite) :
 * seulement dans Pulse pour Windows et si la fenêtre est assez large. En dessous, ou sur le
 * téléphone, c'est la disposition habituelle avec les onglets en bas.
 */
const QUERY = '(min-width: 900px)';

function subscribe(cb: () => void) {
  if (!isDesktop()) return () => undefined;
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function snapshot() {
  return isDesktop() && window.matchMedia(QUERY).matches;
}

export function useWideLayout() {
  return useSyncExternalStore(subscribe, snapshot);
}
