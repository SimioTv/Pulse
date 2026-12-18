import { useSyncExternalStore } from 'react';
import { t } from '../i18n';

export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'library'; tab?: string }
  | { name: 'album'; id: string }
  | { name: 'artist'; id: string }
  | { name: 'playlist'; id: string }
  | { name: 'playlistEdit'; id: string }
  | { name: 'settings'; section?: string }
  | { name: 'appearance' }
  | { name: 'licenses' }
  | { name: 'liked' }
  | { name: 'browseArtists' }
  | { name: 'recap'; period?: string }
  | { name: 'genre'; id: string; title: string };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  switch (parts[0]) {
    case 'search':
      return { name: 'search' };
    case 'library':
      return { name: 'library', tab: parts[1] };
    case 'album':
      return parts[1] ? { name: 'album', id: parts[1] } : { name: 'home' };
    case 'artist':
      return parts[1] ? { name: 'artist', id: parts[1] } : { name: 'home' };
    case 'playlist':
      if (parts[1] && parts[2] === 'edit') return { name: 'playlistEdit', id: parts[1] };
      return parts[1] ? { name: 'playlist', id: parts[1] } : { name: 'home' };
    case 'settings':
      if (parts[1] === 'appearance') return { name: 'appearance' };
      if (parts[1] === 'licenses') return { name: 'licenses' };
      return { name: 'settings', section: parts[1] };
    case 'liked':
      return { name: 'liked' };
    case 'recap':
      return { name: 'recap', period: parts[1] };
    case 'browse':
      return { name: 'browseArtists' };
    case 'genre':
      return parts[1] ? { name: 'genre', id: parts[1], title: parts[2] ?? t('common.genre') } : { name: 'search' };
    default:
      return { name: 'home' };
  }
}

export type Tab = 'home' | 'search' | 'library' | 'settings';

/** Section à laquelle appartient une page ; null pour les pages de détail (album, artiste, playlist). */
export function sectionOf(name: Route['name']): Tab | null {
  if (name === 'home' || name === 'recap') return 'home';
  if (name === 'search' || name === 'genre') return 'search';
  if (name === 'library' || name === 'liked' || name === 'browseArtists') return 'library';
  if (name === 'settings' || name === 'appearance' || name === 'licenses') return 'settings';
  return null;
}

/** Page d'entrée d'un onglet (Recherche, Bibliothèque, Réglages) : Retour y ramène à l'Accueil. */
export function isTabRoot(route: Route) {
  return route.name === 'search' || route.name === 'library' || route.name === 'settings';
}

/** Profondeur de la page courante dans l'app (0 = première page ouverte). */
function depth(): number {
  const d = (history.state as { depth?: unknown } | null)?.depth;
  return typeof d === 'number' && d > 0 ? d : 0;
}

/** Position de défilement mémorisée par page (hash). */
export const scrollPositions = new Map<string, number>();
/** Appelés quand on arrive sur un onglet depuis un autre : la page repart de zéro */
export const tabResets = new Set<(tab: Tab) => void>();

export function navigate(path: string, replace = false) {
  const target = '#' + (path.startsWith('/') ? path : `/${path}`);
  if (location.hash === target) return;
  const to = parse(target);
  const tab = sectionOf(to.name);
  // Depuis une page de détail (album ouvert depuis la recherche…), on reste dans l'onglet d'où on l'a ouverte.
  const from = sectionOf(parse(location.hash).name) ?? lastSection;
  if (tab && (to.name === 'home' || isTabRoot(to)) && tab !== from) {
    for (const h of [...scrollPositions.keys()]) if (sectionOf(parse(h).name) === tab) scrollPositions.delete(h);
    tabResets.forEach((fn) => fn(tab));
  }
  if (replace) history.replaceState({ depth: depth() }, '', target);
  else history.pushState({ depth: depth() + 1 }, '', target);
  notify();
}

/**
 * Retour : rien sur l'Accueil ; depuis un onglet, retour à l'Accueil (sans repasser par
 * les onglets visités) ; depuis une page de détail, page précédente.
 * Renvoie false si on était déjà sur l'Accueil.
 */
export function goBack(): boolean {
  if (isRootHash(location.hash)) return false;
  if (isTabRoot(parse(location.hash)) || depth() === 0) navigate('/home', true);
  else history.back();
  return true;
}

// Dernier onglet principal visité (Accueil, Recherche ou Bibliothèque), pour quitter les Réglages.
let lastTabHash = '#/home';
// Onglet de la dernière page qui en avait un (les pages de détail n'en ont pas).
let lastSection: Tab = 'home';
function remember() {
  const route = parse(location.hash);
  lastSection = sectionOf(route.name) ?? lastSection;
  if (route.name === 'home' || (isTabRoot(route) && route.name !== 'settings')) lastTabHash = location.hash || '#/home';
}

/** Flèche des Réglages : retour au dernier onglet visité. */
export function leaveSettings() {
  navigate(lastTabHash.slice(1), true);
}

const subs = new Set<() => void>();
function notify() {
  remember();
  subs.forEach((s) => s());
}
window.addEventListener('popstate', notify);
window.addEventListener('hashchange', notify);

export function useHash() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => location.hash || '#/home',
  );
}

export function isRootHash(hash: string) {
  return hash === '' || hash === '#/' || hash === '#/home';
}
