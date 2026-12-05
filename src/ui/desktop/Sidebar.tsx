import { useMemo, useState } from 'react';
import { BrandWordmark } from '../components/Brand';
import { Avatar, openCreateMenu } from '../components/Actions';
import { Cover } from '../components/Cover';
import { IconHeart, IconHome, IconLibrary, IconPlus, IconSearch, IconSettings } from '../components/Icons';
import { navigate, parse, sectionOf, useHash } from '../router';
import { useClient, useAuth } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { t } from '../../i18n';

type Filter = 'playlists' | 'albums' | 'artists';

interface Entry {
  key: string;
  path: string;
  title: string;
  subtitle: string;
  image?: string;
  round?: boolean;
  liked?: boolean;
}

/**
 * Colonne de gauche de Pulse pour Windows : navigation et bibliothèque toujours visibles.
 * Même requête (et même cache) que la page Bibliothèque.
 */
export function Sidebar() {
  const client = useClient();
  const { client: c } = useAuth();
  const hash = useHash();
  const route = parse(hash);
  const section = sectionOf(route.name);
  const [filter, setFilter] = useState<Filter>('playlists');

  const { data } = useQuery('library', async () => {
    const [playlists, albums, artists, liked] = await Promise.all([
      client.playlists(),
      client.albums({ favorites: true, sort: 'name', limit: 1000 }),
      client.favoriteArtists(),
      client.tracks({ favorites: true, limit: 1 }),
    ]);
    return { playlists, albums: albums.items, artists, likedCount: liked.total };
  });

  const entries = useMemo<Entry[]>(() => {
    if (!data) return [];
    if (filter === 'albums') {
      return data.albums.map((a) => ({
        key: a.id,
        path: `/album/${a.id}`,
        title: a.name,
        subtitle: `${t('common.album')} · ${a.artist}`,
        image: client.imageUrl(a.id, a.imageTag, 96),
      }));
    }
    if (filter === 'artists') {
      return data.artists.map((a) => ({
        key: a.id,
        path: `/artist/${a.id}`,
        title: a.name,
        subtitle: t('common.artist'),
        image: a.imageTag ? client.imageUrl(a.id, a.imageTag, 96) : undefined,
        round: true,
      }));
    }
    return [
      {
        key: 'liked',
        path: '/liked',
        title: t('liked.title'),
        subtitle: `${t('common.playlist')} · ${t('common.tracks', { n: data.likedCount })}`,
        liked: true,
      },
      ...data.playlists.map((p) => ({
        key: p.id,
        path: `/playlist/${p.id}`,
        title: p.name,
        subtitle: `${t('common.playlist')}${p.trackCount ? ` · ${t('common.tracks', { n: p.trackCount })}` : ''}`,
        image: p.imageTag ? client.imageUrl(p.id, p.imageTag, 96) : undefined,
      })),
    ];
  }, [data, filter, client]);

  const currentPath = '/' + hash.replace(/^#?\/?/, '');
  const go = (path: string) => {
    if (currentPath !== path) navigate(path);
  };

  return (
    <nav className="sidebar" aria-label={t('desktop.navigation')}>
      <div className="sidebar__brand">
        <BrandWordmark />
      </div>
      <button className={`sidebar__nav ${section === 'home' ? 'is-active' : ''}`} onClick={() => go('/home')}>
        <IconHome filled={section === 'home'} size={22} />
        {t('nav.home')}
      </button>
      <button className={`sidebar__nav ${section === 'search' ? 'is-active' : ''}`} onClick={() => go('/search')}>
        <IconSearch filled={section === 'search'} size={22} />
        {t('nav.search')}
      </button>

      <div className="sidebar__lib-head">
        <button
          className={`sidebar__nav sidebar__nav--plain ${section === 'library' ? 'is-active' : ''}`}
          onClick={() => go('/library')}
        >
          <IconLibrary filled={section === 'library'} size={22} />
          {t('nav.library')}
        </button>
        <button className="icon-btn" onClick={openCreateMenu} aria-label={t('nav.create')}>
          <IconPlus size={20} />
        </button>
      </div>
      <div className="sidebar__chips" role="tablist">
        {(['playlists', 'albums', 'artists'] as const).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            className={`chip ${filter === f ? 'is-active' : ''}`}
            onClick={() => setFilter(f)}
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
            {e.liked ? (
              <span className="sidebar__liked">
                <IconHeart filled size={18} />
              </span>
            ) : (
              <Cover src={e.image} className={`cover--side ${e.round ? 'cover--round' : ''}`} />
            )}
            <span className="sidebar__text">
              <span className="sidebar__title">{e.title}</span>
              <span className="sidebar__sub">{e.subtitle}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="sidebar__foot">
        <Avatar size={30} onClick={() => go('/settings')} />
        <span className="sidebar__user">{c?.session.userName}</span>
        <button
          className={`icon-btn ${section === 'settings' ? 'is-active' : ''}`}
          onClick={() => go('/settings')}
          aria-label={t('settings.title')}
        >
          <IconSettings size={22} />
        </button>
      </div>
    </nav>
  );
}
