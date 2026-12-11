import { useMemo, useState } from 'react';
import { openCreateMenu } from '../components/Actions';
import { Cover } from '../components/Cover';
import { IconHeart, IconLibrary, IconPin, IconPlus } from '../components/Icons';
import { navigate, parse, sectionOf, useHash } from '../router';
import { useClient } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { usePins, useSettings } from '../../state/settings';
import { libraryItems, LIBRARY_KEY, loadMyLibrary, sortItems, type Item } from '../libraryItems';
import { t } from '../../i18n';

type Filter = 'all' | 'playlists' | 'albums' | 'artists';
const KINDS: Record<Filter, Item['kind'][]> = {
  all: ['liked', 'playlist', 'album', 'artist'],
  playlists: ['liked', 'playlist'],
  albums: ['album'],
  artists: ['artist'],
};
const PATH: Record<Item['kind'], string> = {
  liked: '/liked',
  playlist: '/playlist/',
  album: '/album/',
  artist: '/artist/',
};

/**
 * Colonne de gauche de Pulse pour Windows : navigation et bibliothèque toujours visibles.
 * Même contenu, même cache et mêmes épingles que la page Bibliothèque : épinglés en premier,
 * filtres Playlists / Albums / Artistes (un second clic revient à tout afficher), comme Spotify.
 */
export function Sidebar() {
  const client = useClient();
  const hash = useHash();
  const route = parse(hash);
  const section = sectionOf(route.name);
  const [filter, setFilter] = useState<Filter>('all');
  const pins = usePins();
  const settings = useSettings();
  const { data } = useQuery(LIBRARY_KEY, () => loadMyLibrary(client));

  const entries = useMemo(() => {
    if (!data) return [];
    const kinds = KINDS[filter];
    return sortItems(
      libraryItems(data, client).filter((it) => kinds.includes(it.kind)),
      settings.librarySort,
      pins,
    ).map((it) => ({ ...it, path: it.kind === 'liked' ? PATH.liked : PATH[it.kind] + it.id }));
  }, [data, filter, client, pins, settings.librarySort]);

  const currentPath = '/' + hash.replace(/^#?\/?/, '');
  const go = (path: string) => {
    if (currentPath !== path) navigate(path);
  };

  return (
    <nav className="sidebar" aria-label={t('desktop.navigation')}>
      <div className="sidebar__lib-head">
        <button
          className={`sidebar__nav sidebar__nav--plain ${section === 'library' ? 'is-active' : ''}`}
          onClick={() => go('/library')}
        >
          <IconLibrary filled={section === 'library'} size={22} />
          {t('nav.library')}
        </button>
        <button className="pill pill--small sidebar__create" onClick={openCreateMenu}>
          <IconPlus size={18} />
          {t('nav.create')}
        </button>
      </div>
      <div className="sidebar__chips" role="tablist">
        {(['playlists', 'albums', 'artists'] as const).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            className={`chip ${filter === f ? 'is-active' : ''}`}
            onClick={() => setFilter(filter === f ? 'all' : f)}
          >
            {t(`library.${f}`)}
          </button>
        ))}
      </div>
      <div className="sidebar__list">
        {entries.map((e) => (
          <button
            key={e.key}
            className={`sidebar__item ${currentPath === e.path ? 'is-active' : ''}`}
            onClick={() => go(e.path)}
          >
            {e.kind === 'liked' ? (
              <span className="sidebar__liked">
                <IconHeart filled size={18} />
              </span>
            ) : (
              <Cover src={e.image} className={`cover--side ${e.round ? 'cover--round' : ''}`} round={e.round} />
            )}
            <span className="sidebar__text">
              <span className="sidebar__title">{e.title}</span>
              <span className="sidebar__sub">
                {pins.includes(e.key) && <IconPin size={12} className="accent" />}
                {e.subtitle}
              </span>
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}
