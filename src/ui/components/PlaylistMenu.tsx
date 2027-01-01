import { useEffect, useMemo, useRef, useState } from 'react';
import type { Album, Playlist, Track } from '../../core/jellyfin/types';
import { useClient } from '../../state/auth';
import { refetch, useQuery } from '../../state/cache';
import { isDisliked } from '../../state/likes';
import { usePlayer } from '../../state/player';
import { togglePin, usePins } from '../../state/settings';
import { toast } from '../../state/toast';
import { t, type MessageKey } from '../../i18n';
import { usePaged } from '../usePaged';
import { LIBRARY_KEY } from '../libraryItems';
import { pushOverlay } from '../overlays';
import { goBack, navigate } from '../router';
import { Cover } from './Cover';
import {
  IconBack,
  IconCheck,
  IconChevronRight,
  IconEdit,
  IconGlobe,
  IconLock,
  IconPause,
  IconPin,
  IconPlay,
  IconPlaylistAdd,
  IconPlayNext,
  IconPlus,
  IconSearch,
  IconTrash,
} from './Icons';
import { ConfirmSheet, openSheet, Sheet, SheetGrip } from './Sheet';

/**
 * Menu ⋯ d'une playlist : ajouter des titres, modifier, lire ensuite, file d'attente, épingler,
 * rendre publique ou privée, supprimer. Les actions qui modifient la playlist ne sont proposées
 * que si le serveur dit qu'on peut la modifier (propriétaire ou partage en écriture).
 */

export const accessKey = (id: string) => `playlist-access:${id}`;

export function usePlaylistAccess(id: string) {
  const client = useClient();
  return useQuery(accessKey(id), () => client.playlistAccess(id)).data;
}

function refresh(id: string) {
  refetch(`playlist:${id}`);
  refetch(accessKey(id));
  refetch(LIBRARY_KEY);
  refetch('playlists');
}

export function openPlaylistMenu(playlist: Playlist, tracks: Track[]) {
  openSheet((close) => <PlaylistMenu playlist={playlist} tracks={tracks} onClose={close} />);
}

function PlaylistMenu({ playlist, tracks, onClose }: { playlist: Playlist; tracks: Track[]; onClose: () => void }) {
  const client = useClient();
  const player = usePlayer();
  const access = usePlaylistAccess(playlist.id);
  const pins = usePins();
  const pinKey = `playlist:${playlist.id}`;
  const pinned = pins.includes(pinKey);
  const image = playlist.imageTag
    ? client.imageUrl(playlist.id, playlist.imageTag, 120)
    : tracks[0]
      ? client.imageUrl(tracks[0].imageId, tracks[0].imageTag, 120)
      : undefined;

  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const later = (fn: () => void) => () => {
    onClose();
    setTimeout(fn, 60);
  };

  const setPublic = async (isPublic: boolean) => {
    try {
      await client.updatePlaylist(playlist.id, { isPublic });
      refresh(playlist.id);
      toast(isPublic ? t('playlist.nowPublic') : t('playlist.nowPrivate'));
    } catch {
      toast(t('playlist.saveError'));
    }
  };

  return (
    <Sheet onClose={onClose}>
      <div className="sheet__head">
        <Cover src={image} className="cover--sm" />
        <div className="sheet__titles">
          <strong>{playlist.name}</strong>
          <span>
            {t('common.playlist')} · {t('common.tracks', { n: tracks.length })}
          </span>
        </div>
      </div>
      {access?.canEdit && (
        <>
          <button className="sheet__item" onClick={later(() => openAddTracks(playlist, tracks))}>
            <IconPlus /> {t('playlist.addTracks')}
          </button>
          <button className="sheet__item" onClick={act(() => navigate(`/playlist/${playlist.id}/edit`))}>
            <IconEdit />
            <span className="sheet__item-text">
              {t('playlist.edit')}
              <small>{t('playlist.editHint')}</small>
            </span>
          </button>
        </>
      )}
      {tracks.length > 0 && (
        <>
          <button className="sheet__item" onClick={act(() => void player.playNext(tracks))}>
            <IconPlayNext /> {t('menu.playNext')}
          </button>
          <button className="sheet__item" onClick={act(() => void player.addToQueue(tracks))}>
            <IconPlaylistAdd /> {t('menu.addToQueue')}
          </button>
        </>
      )}
      <button className="sheet__item" onClick={act(() => togglePin(pinKey))}>
        <IconPin /> {pinned ? t('library.unpin') : t('library.pin')}
      </button>
      {access?.canEdit && (
        <button className="sheet__item" onClick={act(() => void setPublic(!access.isPublic))}>
          {access.isPublic ? <IconLock /> : <IconGlobe />}
          <span className="sheet__item-text">
            {access.isPublic ? t('playlist.makePrivate') : t('playlist.makePublic')}
            <small>{access.isPublic ? t('playlist.makePrivateHint') : t('playlist.makePublicHint')}</small>
          </span>
        </button>
      )}
      {access?.canEdit && (
        <button className="sheet__item sheet__item--danger" onClick={later(() => confirmDeletePlaylist(playlist))}>
          <IconTrash /> {t('playlist.delete')}
        </button>
      )}
    </Sheet>
  );
}

/** Confirmation, puis suppression ; `back` : revenir en arrière (depuis la page de la playlist). */
export function confirmDeletePlaylist(playlist: Pick<Playlist, 'id' | 'name'>, back = true) {
  openSheet((close) => <DeletePlaylist playlist={playlist} back={back} onClose={close} />);
}

function DeletePlaylist({
  playlist,
  back,
  onClose,
}: {
  playlist: Pick<Playlist, 'id' | 'name'>;
  back: boolean;
  onClose: () => void;
}) {
  const client = useClient();
  return (
    <ConfirmSheet
      title={t('playlist.deleteConfirm', { name: playlist.name })}
      message={t('playlist.deleteMessage')}
      confirm={t('playlist.delete')}
      danger
      onClose={onClose}
      onConfirm={() => {
        void (async () => {
          try {
            await client.deletePlaylist(playlist.id);
            refresh(playlist.id);
            toast(t('playlist.deleted'));
            if (back) goBack();
          } catch {
            toast(t('playlist.deleteError'));
          }
        })();
      }}
    />
  );
}

/* ------------------------------------------------------------ ajouter des titres */

export function openAddTracks(playlist: Playlist, tracks: Track[]) {
  openSheet((close) => <AddTracks playlist={playlist} existing={tracks} onClose={close} />);
}

type AddSource = 'recent' | 'suggest' | 'liked' | 'albums';
const ADD_SOURCES: { id: AddSource; label: MessageKey }[] = [
  { id: 'recent', label: 'playlist.addRecent' },
  { id: 'suggest', label: 'playlist.addSuggest' },
  { id: 'liked', label: 'playlist.addLiked' },
  { id: 'albums', label: 'playlist.addAlbums' },
];

/**
 * Ajouter des titres à une playlist, façon Spotify : écoutés récemment (par défaut), suggestions, titres likés,
 * albums (un album s'ajoute en entier ou titre par titre) ; défilement sans fin ; recherche par-dessus tout.
 */
function AddTracks({ playlist, existing, onClose }: { playlist: Playlist; existing: Track[]; onClose: () => void }) {
  const client = useClient();
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<AddSource>('recent');
  const [album, setAlbum] = useState<Album | null>(null);
  const [inPlaylist] = useState(() => new Set(existing.map((tr) => tr.id)));
  const [added, setAdded] = useState<Set<string>>(() => new Set(inPlaylist));
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const player = usePlayer();
  const playerRef = useRef(player);
  playerRef.current = player;

  // Extrait de 30 s pris vers le tiers du titre ; la lecture en cours est mise en pause puis reprend.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = useRef<{ audio: HTMLAudioElement; timer: number; resume: boolean } | null>(null);
  const stopPreview = () => {
    const pv = preview.current;
    if (!pv) return;
    preview.current = null;
    clearTimeout(pv.timer);
    pv.audio.pause();
    pv.audio.removeAttribute('src');
    setPreviewId(null);
    if (pv.resume && !playerRef.current.isPlaying) void playerRef.current.toggle();
  };
  const togglePreview = (tr: Track) => {
    const same = preview.current && previewId === tr.id;
    const resume = preview.current?.resume ?? false;
    if (preview.current) {
      preview.current.resume = false;
      stopPreview();
    }
    if (same) {
      if (resume && !playerRef.current.isPlaying) void playerRef.current.toggle();
      return;
    }
    const wasPlaying = resume || playerRef.current.isPlaying;
    if (playerRef.current.isPlaying) void playerRef.current.toggle();
    const dur = tr.durationMs || 0;
    const audio = new Audio(client.previewUrl(tr.id, dur > 60_000 ? dur * 0.3 : 0));
    const pv = { audio, timer: window.setTimeout(stopPreview, 30_000), resume: wasPlaying };
    preview.current = pv;
    audio.addEventListener('ended', stopPreview);
    audio.addEventListener('error', () => {
      stopPreview();
      toast(t('playlist.previewError'));
    });
    void audio.play().catch(() => undefined);
    setPreviewId(tr.id);
  };
  useEffect(() => stopPreview, []);

  useEffect(() => {
    const id = setTimeout(() => setQuery(term.trim()), 300);
    return () => clearTimeout(id);
  }, [term]);

  // Suggestions : mix Jellyfin à partir de la playlist (ou de son premier titre), sans les titres « je n'aime pas ».
  const suggestions = useQuery(
    source === 'suggest' ? `playlist-suggest:${playlist.id}` : 'playlist-suggest:',
    async () => {
      if (source !== 'suggest') return [];
      const mix = existing.length
        ? await client.instantMix(playlist.id, 80).catch(() => client.instantMix(existing[0].id, 80))
        : await client.randomTracks(60);
      return mix.filter((tr) => !isDisliked(tr.id, tr.disliked));
    },
  );
  const results = useQuery(query ? `playlist-search:${query}` : 'playlist-search:', async () =>
    query ? (await client.search(query)).tracks : [],
  );
  // Même clé et même forme que la page Album : le cache est partagé.
  const albumData = useQuery(album ? `album:${album.id}` : 'add-album:', async () =>
    album ? client.album(album.id) : { album: null, tracks: [] as Track[] },
  );
  const albumTracks = { data: albumData.data?.tracks };
  const root = () => listRef.current;
  const recent = usePaged<Track>(
    source === 'recent' && !query ? 'add:recent' : 'add:off',
    (start) =>
      source === 'recent' && !query
        ? client.tracks({ sort: 'DatePlayed', order: 'Descending', played: true, start, limit: 50 })
        : Promise.resolve({ items: [], total: 0 }),
    root,
  );
  const liked = usePaged<Track>(
    source === 'liked' && !query ? 'add:liked' : 'add:off',
    (start) =>
      source === 'liked' && !query
        ? client.tracks({ favorites: true, sort: 'DateCreated', order: 'Descending', start, limit: 50 })
        : Promise.resolve({ items: [], total: 0 }),
    root,
  );
  const albums = usePaged<Album>(
    source === 'albums' && !query ? 'add:albums' : 'add:off',
    (start) =>
      source === 'albums' && !query
        ? client.albums({ sort: 'recent', start, limit: 40 })
        : Promise.resolve({ items: [], total: 0 }),
    root,
  );

  const tracks: Track[] | null = useMemo(() => {
    const src = query
      ? results.data
      : album
        ? albumTracks.data
        : source === 'recent'
          ? recent.items
          : source === 'liked'
            ? liked.items
            : source === 'suggest'
              ? suggestions.data
              : [];
    if (!src) return null;
    // Déjà dans la playlist : on ne le propose plus (ceux ajoutés depuis cette feuille restent, cochés).
    const seen = new Set<string>(inPlaylist);
    return src.filter((tr) => !seen.has(tr.id) && !!seen.add(tr.id));
  }, [query, results.data, album, albumTracks.data, source, recent.items, liked.items, suggestions.data, inPlaylist]);

  const countRef = useRef(count);
  countRef.current = count;
  const close = () => {
    if (countRef.current) {
      refetch(`playlist:${playlist.id}`);
      refetch(LIBRARY_KEY);
      refetch('playlists');
    }
    onClose();
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => pushOverlay(close), []);

  const add = async (list: Track[]) => {
    const todo = list.filter((tr) => !added.has(tr.id) && !isDisliked(tr.id, tr.disliked));
    if (!todo.length || busy) return;
    setBusy(todo.length === 1 ? todo[0].id : 'all');
    try {
      await client.addToPlaylist(
        playlist.id,
        todo.map((tr) => tr.id),
      );
      setAdded((s) => {
        const n = new Set(s);
        todo.forEach((tr) => n.add(tr.id));
        return n;
      });
      setCount((c) => c + todo.length);
      if (todo.length > 1) toast(t('playlist.addedN', { n: todo.length }));
    } catch {
      toast(t('playlist.addError'));
    } finally {
      setBusy(null);
    }
  };

  const paged =
    !query && !album
      ? source === 'recent'
        ? recent
        : source === 'liked'
          ? liked
          : source === 'albums'
            ? albums
            : null
      : null;
  const showAlbums = !query && !album && source === 'albums';
  const left = album ? (albumTracks.data ?? []).filter((tr) => !added.has(tr.id)) : [];

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div
        className="sheet sheet--tall"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t('playlist.addTracks')}
      >
        <SheetGrip onClose={close} />
        <div className="add-tracks__head">
          <strong>{t('playlist.addTo', { name: playlist.name })}</strong>
          <button className="pill pill--small" onClick={close}>
            {t('playlist.done')}
          </button>
        </div>
        <label className="add-tracks__search">
          <IconSearch size={20} />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t('playlist.searchTracks')}
            autoComplete="off"
            enterKeyHint="search"
          />
        </label>
        {!query && !album && (
          <div className="chips add-tracks__chips">
            {ADD_SOURCES.map((s) => (
              <button
                key={s.id}
                className={`chip ${source === s.id ? 'is-active' : ''}`}
                onClick={() => {
                  setSource(s.id);
                  listRef.current?.scrollTo({ top: 0 });
                }}
              >
                {t(s.label)}
              </button>
            ))}
          </div>
        )}
        {album && !query && (
          <div className="add-tracks__album">
            <button className="icon-btn" onClick={() => setAlbum(null)} aria-label={t('common.back')}>
              <IconBack size={22} />
            </button>
            <span className="sheet__titles">
              <strong>{album.name}</strong>
              <span>{album.artist}</span>
            </span>
            <button className="pill pill--small" disabled={!left.length || !!busy} onClick={() => void add(left)}>
              {left.length ? t('playlist.addAll', { n: left.length }) : t('playlist.allAdded')}
            </button>
          </div>
        )}
        <div className="add-tracks__list" ref={listRef}>
          {showAlbums
            ? albums.items.map((al) => (
                <button key={al.id} className="add-tracks__row add-tracks__row--btn" onClick={() => setAlbum(al)}>
                  <Cover src={client.imageUrl(al.id, al.imageTag, 120)} className="cover--sm" />
                  <span className="sheet__titles">
                    <strong>{al.name}</strong>
                    <span>{al.artist}</span>
                  </span>
                  <IconChevronRight size={20} />
                </button>
              ))
            : tracks?.map((tr) => {
                const done = added.has(tr.id);
                return (
                  <div key={tr.id} className="add-tracks__row">
                    <button
                      className={`add-tracks__preview ${previewId === tr.id ? 'is-playing' : ''}`}
                      onClick={() => togglePreview(tr)}
                      aria-label={
                        previewId === tr.id ? t('playlist.previewStop') : t('playlist.preview', { title: tr.title })
                      }
                    >
                      <Cover src={client.imageUrl(tr.imageId, tr.imageTag, 120)} className="cover--sm" />
                      <span className="add-tracks__preview-icon">
                        {previewId === tr.id ? <IconPause size={18} /> : <IconPlay size={18} />}
                      </span>
                    </button>
                    <span className="sheet__titles">
                      <strong>{tr.title}</strong>
                      <span>{tr.artist}</span>
                    </span>
                    <button
                      className={`add-tracks__btn ${done ? 'is-done' : ''}`}
                      onClick={() => void add([tr])}
                      disabled={done || busy === tr.id}
                      aria-label={
                        done ? t('playlist.added', { title: tr.title }) : t('playlist.add', { title: tr.title })
                      }
                    >
                      {done ? <IconCheck size={18} /> : <IconPlus size={18} />}
                    </button>
                  </div>
                );
              })}
          {(tracks === null || paged?.loading) && <span className="spinner" />}
          {!paged?.loading && tracks?.length === 0 && !showAlbums && (
            <p className="sheet__message">
              {query ? t('search.noResults', { term: query }) : t('playlist.addNothing')}
            </p>
          )}
          {paged && <div ref={paged.sentinel} className="sentinel" />}
        </div>
      </div>
    </div>
  );
}
