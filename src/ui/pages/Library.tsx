import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { FEATURES } from '../../platform/features';
import type { Album, AlbumSort, Artist } from '../../core/jellyfin/types';
import { Avatar, openCreateMenu } from '../components/Actions';
import { Cover } from '../components/Cover';
import {
  IconClose,
  IconGrid,
  IconHeart,
  IconList,
  IconPin,
  IconPlus,
  IconSearch,
  IconShuffle,
  IconSort,
} from '../components/Icons';
import { openSheet, PickerSheet, Sheet } from '../components/Sheet';
import { TrackRow } from '../components/TrackRow';
import { navigate } from '../router';
import { useClient } from '../../state/auth';
import { invalidate, useQuery } from '../../state/cache';
import { useRefreshHandler } from '../elastic';
import { formatBytes, removeCollection, useOfflineLibrary } from '../../state/downloads';
import { usePlayer } from '../../state/player';
import { openedAt, togglePin, updateSettings, usePins, useSettings } from '../../state/settings';
import { locale, t } from '../../i18n';

type Tab = 'playlists' | 'albums' | 'artists' | 'downloads';

const TABS: { id: Tab; label: string }[] = [
  { id: 'playlists', label: t('library.playlists') },
  { id: 'albums', label: t('library.albums') },
  { id: 'artists', label: t('library.artists') },
  { id: 'downloads', label: t('home.downloaded') },
].filter((tab) => tab.id !== 'downloads' || FEATURES.downloads) as { id: Tab; label: string }[];

/** Élément affiché dans la bibliothèque (liste ou grille). */
interface Item {
  key: string;
  kind: 'liked' | 'playlist' | 'album' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  image?: string;
  round?: boolean;
  date: number;
}

export function LibraryPage({ tab: tabParam }: { tab?: string }) {
  const tab = TABS.find((tr) => tr.id === tabParam)?.id;
  const settings = useSettings();
  const [searching, setSearching] = useState(false);
  const [round, setRound] = useState(0);
  const refresh = useCallback(async () => {
    invalidate('library');
    invalidate('playlists');
    setRound((r) => r + 1);
    await new Promise((r) => setTimeout(r, 600));
  }, []);
  useRefreshHandler(refresh);
  const [filter, setFilter] = useState('');

  return (
    <div className="page page--library">
      <header className="lib-head">
        <Avatar />
        <h1>{t('nav.library')}</h1>
        <button className="icon-btn" onClick={() => setSearching((v) => !v)} aria-label={t('library.searchIn')}>
          <IconSearch />
        </button>
        <button className="icon-btn" onClick={openCreateMenu} aria-label={t('nav.create')}>
          <IconPlus size={28} />
        </button>
      </header>

      <div className="chips">
        {tab && (
          <button
            className="chip chip--icon"
            onClick={() => navigate('/library', true)}
            aria-label={t('library.showAll')}
          >
            <IconClose size={18} />
          </button>
        )}
        {TABS.filter((tr) => !tab || tr.id === tab).map((tr) => (
          <button
            key={tr.id}
            className={`chip ${tab === tr.id ? 'is-active' : ''}`}
            onClick={() => navigate(tab === tr.id ? '/library' : `/library/${tr.id}`, true)}
          >
            {tr.label}
          </button>
        ))}
      </div>

      {searching && (
        <div className="search-box search-box--dark">
          <IconSearch size={20} />
          <input
            autoFocus
            placeholder={t('library.searchPlaceholder')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter && (
            <button className="icon-btn small" onClick={() => setFilter('')} aria-label={t('common.clear')}>
              <IconClose size={18} />
            </button>
          )}
        </div>
      )}

      {tab !== 'downloads' && (
        <div className="lib-toolbar">
          {tab === 'albums' ? (
            <AlbumSortButton />
          ) : (
            <button
              className="lib-sort"
              onClick={() => updateSettings({ librarySort: settings.librarySort === 'recent' ? 'name' : 'recent' })}
            >
              <IconSort size={18} />{' '}
              {settings.librarySort === 'recent' ? t('library.sortRecent') : t('library.sortName')}
            </button>
          )}
          <button
            className="icon-btn small"
            onClick={() => updateSettings({ libraryView: settings.libraryView === 'list' ? 'grid' : 'list' })}
            aria-label={t('library.changeView')}
          >
            {settings.libraryView === 'list' ? <IconGrid size={20} /> : <IconList size={20} />}
          </button>
        </div>
      )}

      {!tab && <MyLibrary key={round} filter={filter} />}
      {tab === 'playlists' && <MyLibrary key={round} filter={filter} only="playlist" />}
      {tab === 'albums' && <AllAlbums filter={filter} />}
      {tab === 'artists' && <AllArtists filter={filter} />}
      {tab === 'downloads' && <DownloadsTab />}
    </div>
  );
}

/* ------------------------------------------------------------ rendu commun */

function ItemsView({ items, footer }: { items: Item[]; footer?: ReactNode }) {
  const { libraryView } = useSettings();
  const pins = usePins();
  const open = (it: Item) => {
    if (it.kind === 'liked') navigate('/liked');
    else navigate(`/${it.kind}/${it.id}`);
  };
  const menu = (it: Item) =>
    openSheet((close) => (
      <Sheet title={it.title} onClose={close}>
        <button
          className="sheet__item"
          onClick={() => {
            togglePin(it.key);
            close();
          }}
        >
          <IconPin /> {pins.includes(it.key) ? t('library.unpin') : t('library.pin')}
        </button>
      </Sheet>
    ));

  const media = (it: Item, big = false) =>
    it.kind === 'liked' ? (
      <span className={`liked-tile ${big ? '' : 'liked-tile--sm'}`}>
        <IconHeart filled size={big ? 40 : 22} />
      </span>
    ) : (
      <Cover round={it.round} src={it.image} className={big ? '' : 'cover--lib'} />
    );

  // Appui long = menu (épingler), appui court = ouvrir.
  const press = (it: Item) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let long = false;
    return {
      onClick: () => {
        if (!long) open(it);
      },
      onContextMenu: (e: MouseEvent) => {
        e.preventDefault();
        menu(it);
      },
      onTouchStart: () => {
        long = false;
        timer = setTimeout(() => {
          long = true;
          menu(it);
        }, 500);
      },
      onTouchEnd: () => clearTimeout(timer),
      onTouchMove: () => clearTimeout(timer),
    };
  };

  if (libraryView === 'grid') {
    return (
      <>
        <div className="grid grid--lib">
          {items.map((it) => (
            <button key={it.key} className={`card ${it.round ? 'card--artist' : ''}`} {...press(it)}>
              {media(it, true)}
              <span className="card__title">{it.title}</span>
              <span className="card__sub">
                {pins.includes(it.key) && <IconPin size={12} className="accent" />} {it.subtitle}
              </span>
            </button>
          ))}
        </div>
        {footer}
      </>
    );
  }
  return (
    <>
      <div className="list">
        {items.map((it) => (
          <button key={it.key} className="list-row" {...press(it)}>
            {media(it)}
            <div className="list-row__body">
              <span className="list-row__title">{it.title}</span>
              <span className="list-row__sub">
                {pins.includes(it.key) && <IconPin size={13} className="accent" />}
                {it.subtitle}
              </span>
            </div>
          </button>
        ))}
      </div>
      {footer}
    </>
  );
}

function sortItems(items: Item[], sort: 'recent' | 'name', pins: string[]) {
  const pinned = items.filter((i) => pins.includes(i.key)).sort((a, b) => pins.indexOf(a.key) - pins.indexOf(b.key));
  const rest = items.filter((i) => !pins.includes(i.key));
  rest.sort((a, b) => (sort === 'name' ? a.title.localeCompare(b.title, locale()) : b.date - a.date));
  return [...pinned, ...rest];
}

function matches(it: Item, filter: string) {
  const f = filter.trim().toLowerCase();
  return !f || it.title.toLowerCase().includes(f) || it.subtitle.toLowerCase().includes(f);
}

/* ------------------------------------------------------------ « Ma bibliothèque » */

function MyLibrary({ filter, only }: { filter: string; only?: 'playlist' }) {
  const client = useClient();
  const settings = useSettings();
  const pins = usePins();
  const { data, error } = useQuery('library', async () => {
    const [playlists, albums, artists, liked] = await Promise.all([
      client.playlists(),
      client.albums({ favorites: true, sort: 'name', limit: 1000 }),
      client.favoriteArtists(),
      client.tracks({ favorites: true, limit: 1 }),
    ]);
    return { playlists, albums: albums.items, artists, likedCount: liked.total };
  });

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    const out: Item[] = [
      {
        key: 'liked',
        kind: 'liked',
        id: 'liked',
        title: t('liked.title'),
        subtitle: `${t('common.playlist')} · ${t('common.tracks', { n: data.likedCount })}`,
        date: Number.MAX_SAFE_INTEGER,
      },
      ...data.playlists.map<Item>((p) => ({
        key: `playlist:${p.id}`,
        kind: 'playlist',
        id: p.id,
        title: p.name,
        subtitle: `${t('common.playlist')}${p.trackCount ? ` · ${t('common.tracks', { n: p.trackCount })}` : ''}`,
        image: p.imageTag ? client.imageUrl(p.id, p.imageTag, 160) : undefined,
        date: openedAt(p.id),
      })),
    ];
    if (only !== 'playlist') {
      out.push(
        ...data.albums.map<Item>((a) => ({
          key: `album:${a.id}`,
          kind: 'album',
          id: a.id,
          title: a.name,
          subtitle: `${t('common.album')} · ${a.artist}`,
          image: client.imageUrl(a.id, a.imageTag, 160),
          date: openedAt(a.id),
        })),
        ...data.artists.map<Item>((a) => ({
          key: `artist:${a.id}`,
          kind: 'artist',
          id: a.id,
          title: a.name,
          subtitle: t('common.artist'),
          image: a.imageTag ? client.imageUrl(a.id, a.imageTag, 160) : undefined,
          round: true,
          date: openedAt(a.id),
        })),
      );
    }
    return sortItems(
      out.filter((i) => matches(i, filter)),
      settings.librarySort,
      pins,
    );
  }, [data, only, filter, settings.librarySort, pins, client]);

  if (error && !data) return <p className="empty">{error}</p>;
  if (!data)
    return (
      <div className="page-loading small">
        <span className="spinner" />
      </div>
    );

  return (
    <ItemsView
      items={items}
      footer={
        <div className="lib-add">
          {only !== 'playlist' && (
            <button className="list-row" onClick={() => navigate('/browse/artists')}>
              <span className="add-tile add-tile--round">
                <IconPlus size={28} />
              </span>
              <span className="list-row__title">{t('library.addArtists')}</span>
            </button>
          )}
          <button className="list-row" onClick={openCreateMenu}>
            <span className="add-tile">
              <IconPlus size={28} />
            </span>
            <span className="list-row__title">{t('library.createPlaylist')}</span>
          </button>
          {only !== 'playlist' && (
            <button className="list-row" onClick={() => navigate('/library/albums', true)}>
              <span className="add-tile">
                <IconPlus size={28} />
              </span>
              <span className="list-row__title">{t('library.browseAlbums')}</span>
            </button>
          )}
        </div>
      }
    />
  );
}

/* ------------------------------------------------------------ tous les albums / artistes */

const SORT_LABELS: Record<AlbumSort, string> = {
  recent: t('home.recentlyAdded'),
  released: t('sort.released'),
  name: t('library.sortName'),
  artist: t('common.artist'),
  year: t('sort.year'),
  random: t('sort.random'),
};
let albumSort: AlbumSort = 'recent';
const albumSortSubs = new Set<(s: AlbumSort) => void>();

function AlbumSortButton() {
  const [sort, setSort] = useState(albumSort);
  return (
    <button
      className="lib-sort"
      onClick={() =>
        openSheet((close) => (
          <PickerSheet
            title={t('sort.title')}
            value={sort}
            options={(Object.keys(SORT_LABELS) as AlbumSort[]).map((s) => ({ value: s, label: SORT_LABELS[s] }))}
            onPick={(s) => {
              albumSort = s;
              setSort(s);
              albumSortSubs.forEach((fn) => fn(s));
            }}
            onClose={close}
          />
        ))
      }
    >
      <IconSort size={18} /> {SORT_LABELS[sort]}
    </button>
  );
}

/** Pagination infinie générique. */
function usePaged<T>(key: string, fetchPage: (start: number) => Promise<{ items: T[]; total: number }>) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyRef = useRef(key);
  const inFlight = useRef<string | null>(null);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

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
      { root: document.querySelector('.content'), rootMargin: '600px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  return { items, total, loading, error, sentinel, retry: loadMore };
}

function AllAlbums({ filter }: { filter: string }) {
  const client = useClient();
  const [sort, setSort] = useState(albumSort);
  const [seed] = useState(() => Date.now());
  useEffect(() => {
    const fn = (s: AlbumSort) => setSort(s);
    albumSortSubs.add(fn);
    return () => void albumSortSubs.delete(fn);
  }, []);
  const { items, total, loading, error, sentinel, retry } = usePaged<Album>(
    `albums:${sort}:${sort === 'random' ? seed : ''}`,
    (start) => client.albums({ sort, start, limit: 60 }),
  );
  const view = items
    .map<Item>((a) => ({
      key: `album:${a.id}`,
      kind: 'album',
      id: a.id,
      title: a.name,
      subtitle: `${a.artist}${a.year ? ` · ${a.year}` : ''}`,
      image: client.imageUrl(a.id, a.imageTag, 200),
      date: 0,
    }))
    .filter((i) => matches(i, filter));
  return (
    <>
      {total !== null && <p className="muted lib-count">{t('common.albums', { n: total })}</p>}
      <ItemsView items={view} />
      {error && (
        <p className="empty">
          {error}{' '}
          <button className="pill" onClick={() => void retry()}>
            {t('common.retry')}
          </button>
        </p>
      )}
      <div ref={sentinel} className="sentinel">
        {loading && <span className="spinner" />}
      </div>
    </>
  );
}

function AllArtists({ filter }: { filter: string }) {
  const client = useClient();
  const { items, loading, error, sentinel, retry } = usePaged<Artist>('artists', (start) =>
    client.artists({ start, limit: 100 }),
  );
  const view = items
    .map<Item>((a) => ({
      key: `artist:${a.id}`,
      kind: 'artist',
      id: a.id,
      title: a.name,
      subtitle: t('common.artist'),
      image: a.imageTag ? client.imageUrl(a.id, a.imageTag, 160) : undefined,
      round: true,
      date: 0,
    }))
    .filter((i) => matches(i, filter));
  return (
    <>
      <ItemsView
        items={view}
        footer={
          <div className="lib-add">
            <button className="list-row" onClick={() => navigate('/browse/artists')}>
              <span className="add-tile add-tile--round">
                <IconPlus size={28} />
              </span>
              <span className="list-row__title">{t('create.followArtists')}</span>
            </button>
          </div>
        }
      />
      {error && (
        <p className="empty">
          {error}{' '}
          <button className="pill" onClick={() => void retry()}>
            {t('common.retry')}
          </button>
        </p>
      )}
      <div ref={sentinel} className="sentinel">
        {loading && <span className="spinner" />}
      </div>
    </>
  );
}

/* ------------------------------------------------------------ téléchargés */

function DownloadsTab() {
  const client = useClient();
  const player = usePlayer();
  const off = useOfflineLibrary();
  return (
    <>
      <div className="lib-toolbar">
        <span className="muted">
          {t('common.tracks', { n: off.count })} · {formatBytes(off.usedBytes)}
          {off.waitingForWifi && ` · ${t('library.waitingWifi')}`}
        </span>
        {off.singles.length + off.collections.length > 0 && (
          <button
            className="pill pill--small"
            onClick={() => {
              const all = Object.values(off.tracks);
              void player.playTracks(all, 0, { shuffle: true, source: { type: 'tracks', name: t('home.downloaded') } });
            }}
          >
            <IconShuffle size={16} /> {t('sort.random')}
          </button>
        )}
      </div>
      {off.collections.length === 0 && off.singles.length === 0 && <p className="empty">{t('library.noDownloads')}</p>}
      <div className="list">
        {off.collections.map((c) => (
          <div key={c.id} className="list-row">
            <button
              className="list-row__main"
              onClick={() =>
                navigate(c.type === 'liked' ? '/liked' : c.type === 'playlist' ? `/playlist/${c.id}` : `/album/${c.id}`)
              }
            >
              {c.type === 'liked' ? (
                <span className="liked-tile liked-tile--sm">
                  <IconHeart filled size={22} />
                </span>
              ) : (
                <Cover src={client.imageUrl(c.imageId, c.imageTag, 160)} className="cover--lib" />
              )}
              <div className="list-row__body">
                <span className="list-row__title">{c.name}</span>
                <span className="list-row__sub">
                  {c.type === 'album' ? t('common.album') : t('common.playlist')} ·{' '}
                  {t('common.tracks', { n: c.trackIds.length })}
                </span>
              </div>
            </button>
            <button
              className="icon-btn small"
              onClick={() => void removeCollection(c.id)}
              aria-label={t('common.delete')}
            >
              <IconClose size={18} />
            </button>
          </div>
        ))}
      </div>
      {off.singles.length > 0 && (
        <section className="section">
          <h2>{t('source.tracks')}</h2>
          <div className="track-list">
            {off.singles.map((tr, i) => (
              <TrackRow
                key={tr.id}
                track={tr}
                onPlay={() =>
                  void player.playTracks(off.singles, i, { source: { type: 'tracks', name: t('home.downloaded') } })
                }
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
