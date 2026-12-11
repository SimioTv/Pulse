import { useEffect, useMemo, useRef, useState } from 'react';
import type { Playlist, Track } from '../../core/jellyfin/types';
import { useClient } from '../../state/auth';
import { refetch, useQuery } from '../../state/cache';
import { isDisliked } from '../../state/likes';
import { usePlayer } from '../../state/player';
import { togglePin, usePins } from '../../state/settings';
import { toast } from '../../state/toast';
import { t } from '../../i18n';
import { LIBRARY_KEY } from '../libraryItems';
import { pushOverlay } from '../overlays';
import { goBack, navigate } from '../router';
import { Cover } from './Cover';
import {
  IconCheck,
  IconEdit,
  IconGlobe,
  IconLock,
  IconPin,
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
        <button className="sheet__item sheet__item--danger" onClick={later(() => confirmDelete(playlist))}>
          <IconTrash /> {t('playlist.delete')}
        </button>
      )}
    </Sheet>
  );
}

function confirmDelete(playlist: Playlist) {
  openSheet((close) => <DeletePlaylist playlist={playlist} onClose={close} />);
}

function DeletePlaylist({ playlist, onClose }: { playlist: Playlist; onClose: () => void }) {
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
            goBack();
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

function AddTracks({ playlist, existing, onClose }: { playlist: Playlist; existing: Track[]; onClose: () => void }) {
  const client = useClient();
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const inPlaylist = useMemo(() => new Set(existing.map((tr) => tr.id)), [existing]);

  useEffect(() => {
    const id = setTimeout(() => setQuery(term.trim()), 300);
    return () => clearTimeout(id);
  }, [term]);

  // Suggestions : mix Jellyfin à partir de la playlist (ou de son premier titre), sans les titres « je n'aime pas ».
  const suggestions = useQuery(`playlist-suggest:${playlist.id}`, async () => {
    const seed = existing.length ? playlist.id : null;
    const mix = seed
      ? await client.instantMix(seed, 60).catch(() => client.instantMix(existing[0].id, 60))
      : await client.randomTracks(40);
    return mix.filter((tr) => !isDisliked(tr.id, tr.disliked));
  });
  const results = useQuery(query ? `playlist-search:${query}` : 'playlist-search:', async () =>
    query ? (await client.search(query)).tracks : [],
  );

  const list = useMemo(() => {
    const src = query ? results.data : suggestions.data;
    if (!src) return null;
    const seen = new Set<string>();
    return src.filter((tr) => !inPlaylist.has(tr.id) && !seen.has(tr.id) && seen.add(tr.id));
  }, [query, results.data, suggestions.data, inPlaylist]);

  const addedRef = useRef(added);
  addedRef.current = added;
  const close = () => {
    if (addedRef.current.size) {
      refetch(`playlist:${playlist.id}`);
      refetch(LIBRARY_KEY);
      refetch('playlists');
    }
    onClose();
  };

  // Retour Android : ferme la feuille.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => pushOverlay(close), []);

  const add = async (tr: Track) => {
    if (added.has(tr.id) || busy) return;
    setBusy(tr.id);
    try {
      await client.addToPlaylist(playlist.id, [tr.id]);
      setAdded((s) => new Set(s).add(tr.id));
    } catch {
      toast(t('playlist.addError'));
    } finally {
      setBusy(null);
    }
  };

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
        {!query && <span className="add-tracks__label">{t('playlist.suggestions')}</span>}
        <div className="add-tracks__list">
          {list === null && <span className="spinner" />}
          {list?.length === 0 && (
            <p className="sheet__message">{query ? t('search.noResults', { term: query }) : t('car.empty')}</p>
          )}
          {list?.map((tr) => {
            const done = added.has(tr.id);
            return (
              <div key={tr.id} className="add-tracks__row">
                <Cover src={client.imageUrl(tr.imageId, tr.imageTag, 120)} className="cover--sm" />
                <span className="sheet__titles">
                  <strong>{tr.title}</strong>
                  <span>{tr.artist}</span>
                </span>
                <button
                  className={`add-tracks__btn ${done ? 'is-done' : ''}`}
                  onClick={() => void add(tr)}
                  disabled={busy === tr.id}
                  aria-label={done ? t('playlist.added', { title: tr.title }) : t('playlist.add', { title: tr.title })}
                >
                  {done ? <IconCheck size={18} /> : <IconPlus size={18} />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
