import { useSyncExternalStore } from 'react';
import { t } from '../i18n';

export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'library'; tab?: string }
  | { name: 'album'; id: string }
  | { name: 'artist'; id: string }
  | { name: 'playlist'; id: string }
  | { name: 'settings' }
  | { name: 'appearance' }
  | { name: 'licenses' }
  | { name: 'liked' }
  | { name: 'requests' }
  | { name: 'browseArtists' }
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
      return parts[1] ? { name: 'playlist', id: parts[1] } : { name: 'home' };
    case 'settings':
      if (parts[1] === 'appearance') return { name: 'appearance' };
      if (parts[1] === 'licenses') return { name: 'licenses' };
      return { name: 'settings' };
    case 'liked':
      return { name: 'liked' };
    case 'requests':
      return { name: 'requests' };
    case 'browse':
      return { name: 'browseArtists' };
    case 'genre':
      return parts[1] ? { name: 'genre', id: parts[1], title: parts[2] ?? t('common.genre') } : { name: 'search' };
    default:
      return { name: 'home' };
  }
}

export function navigate(path: string, replace = false) {
  const target = '#' + (path.startsWith('/') ? path : `/${path}`);
  if (location.hash === target) return;
  if (replace) history.replaceState(null, '', target);
  else history.pushState(null, '', target);
  notify();
}

export function goBack() {
  if (location.hash && location.hash !== '#/' && location.hash !== '#/home') history.back();
}

const subs = new Set<() => void>();
function notify() {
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
