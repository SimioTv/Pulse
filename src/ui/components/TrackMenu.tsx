import { useEffect, useState, useSyncExternalStore } from 'react';
import { FEATURES } from '../../platform/features';
import type { Track } from '../../core/jellyfin/types';
import { pushOverlay } from '../overlays';
import { navigate } from '../router';
import { useClient } from '../../state/auth';
import { setFavoriteOverride, useFavorite } from '../../state/favorites';
import { usePlayer } from '../../state/player';
import { toast } from '../../state/toast';
import { downloadTracks, removeTrack, useTrackDownload } from '../../state/downloads';
import { openAddToPlaylist } from './Actions';
import { refetch, useQuery } from '../../state/cache';
import { LIBRARY_KEY } from '../libraryItems';
import {
  clearDislikeLocally,
  isDisliked,
  setDisliked,
  setExcluded,
  setHidden,
  useDisliked,
  useExcluded,
  useHiddenIn,
  type Context,
} from '../../state/likes';
import { suggest } from '../../state/taste';
import type { JellyfinClient } from '../../core/jellyfin/client';
import { Cover } from './Cover';
import { SheetGrip } from './Sheet';
import {
  IconAlbum,
  IconArtist,
  IconClose,
  IconDislike,
  IconDownload,
  IconExclude,
  IconDownloaded,
  IconHeart,
  IconPlayNext,
  IconPlaylistAdd,
  IconPlus,
  IconRadio,
  IconRemove,
} from './Icons';
import { t } from '../../i18n';

/* ------------------------------------------------------------ store global */

interface MenuState {
  track: Track;
  queueIndex?: number;
  /** Album ou playlist d'où le menu est ouvert : permet « Masquer dans cet album / cette playlist ». */
  context?: Context;
}
let menu: MenuState | null = null;
const subs = new Set<() => void>();

export function openTrackMenu(track: Track, queueIndex?: number, context?: Context) {
  menu = { track, queueIndex, context };
  subs.forEach((s) => s());
}

function closeMenu() {
  menu = null;
  subs.forEach((s) => s());
}

/** Aimer un titre efface son « je n'aime pas ». */
async function undislike(client: JellyfinClient, id: string) {
  if (!isDisliked(id)) return;
  clearDislikeLocally(id);
  await client.setDislike(id, false).catch(() => undefined);
}

/* ------------------------------------------------------------ bouton favori */

export function FavoriteButton({ id, initial, size = 24 }: { id: string; initial?: boolean; size?: number }) {
  const client = useClient();
  const fav = useFavorite(id, initial);
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`icon-btn ${fav ? 'is-active' : ''}`}
      aria-label={fav ? t('fav.remove') : t('fav.add')}
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        setFavoriteOverride(id, !fav);
        try {
          await client.setFavorite(id, !fav);
          if (!fav) await undislike(client, id);
          toast(!fav ? t('fav.added') : t('fav.removed'));
        } catch {
          setFavoriteOverride(id, fav);
          toast(t('fav.error'));
        } finally {
          setBusy(false);
        }
      }}
    >
      <IconHeart size={size} filled={fav} />
    </button>
  );
}

/* ------------------------------------------------------------ feuille d'actions */

export function TrackMenuHost() {
  const state = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => menu,
  );
  const client = useClient();
  const player = usePlayer();
  const fav = useFavorite(state?.track.id, state?.track.isFavorite);
  const dl = useTrackDownload(state?.track.id);
  const disliked = useDisliked(state?.track);
  const hidden = useHiddenIn(state?.context);
  const excluded = useExcluded(state?.track.id);
  const playlistId = state?.context?.type === 'playlist' && state.track.playlistItemId ? state.context.id : null;
  const access = useQuery(playlistId ? `playlist-access:${playlistId}` : null, () =>
    client.playlistAccess(playlistId!),
  ).data;

  useEffect(() => {
    if (!state) return;
    return pushOverlay(closeMenu);
  }, [state]);

  if (!state) return null;
  const { track, queueIndex, context } = state;

  const act = (fn: () => void) => () => {
    closeMenu();
    fn();
  };

  return (
    <div className="sheet-backdrop" onClick={closeMenu}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('common.actions')}>
        <SheetGrip onClose={closeMenu} />
        <div className="sheet__head">
          <Cover src={client.imageUrl(track.imageId, track.imageTag, 120)} className="cover--sm" />
          <div className="sheet__titles">
            <strong>{track.title}</strong>
            <span>{track.artist}</span>
          </div>
          <button className="icon-btn" onClick={closeMenu} aria-label={t('common.close')}>
            <IconClose />
          </button>
        </div>
        <button className="sheet__item" onClick={act(() => void player.playNext([track]))}>
          <IconPlayNext /> {t('menu.playNext')}
        </button>
        <button className="sheet__item" onClick={act(() => void player.addToQueue([track]))}>
          <IconPlaylistAdd /> {t('menu.addToQueue')}
        </button>
        <button
          className="sheet__item"
          onClick={act(async () => {
            setFavoriteOverride(track.id, !fav);
            try {
              await client.setFavorite(track.id, !fav);
              if (!fav) await undislike(client, track.id);
              toast(!fav ? t('fav.added') : t('fav.removed'));
            } catch {
              setFavoriteOverride(track.id, fav);
              toast(t('fav.error'));
            }
          })}
        >
          <IconHeart filled={fav} /> {fav ? t('fav.remove') : t('fav.add')}
        </button>
        <button className="sheet__item" onClick={act(() => openAddToPlaylist([track]))}>
          <IconPlus /> {t('menu.addToPlaylist')}
        </button>
        {!FEATURES.downloads ? null : dl?.state === 'done' ? (
          <button className="sheet__item" onClick={act(() => void removeTrack(track.id))}>
            <IconDownloaded className="accent" /> {t('menu.removeDownload')}
          </button>
        ) : (
          <button className="sheet__item" onClick={act(() => void downloadTracks(client, [track]))}>
            <IconDownload /> {t('menu.download')}
          </button>
        )}
        <button
          className="sheet__item"
          onClick={act(async () => {
            try {
              const mix = await suggest(
                client,
                (await client.instantMix(track.id, 80)).filter((m) => m.id !== track.id),
                50,
              );
              await player.playTracks([track, ...mix], 0, {
                source: { type: 'mix', name: t('menu.radioName', { title: track.title }) },
              });
            } catch {
              toast(t('menu.radioUnavailable'));
            }
          })}
        >
          <IconRadio /> {t('menu.startRadio')}
        </button>
        {track.albumId && (
          <button className="sheet__item" onClick={act(() => navigate(`/album/${track.albumId}`))}>
            <IconAlbum /> {t('menu.goToAlbum')}
          </button>
        )}
        {track.artistId && (
          <button className="sheet__item" onClick={act(() => navigate(`/artist/${track.artistId}`))}>
            <IconArtist /> {t('menu.goToArtist')}
          </button>
        )}
        {context && (
          <button className="sheet__item" onClick={act(() => setHidden(context, track.id, !hidden.has(track.id)))}>
            <IconClose />{' '}
            {hidden.has(track.id)
              ? t(context.type === 'album' ? 'hide.showAlbum' : 'hide.showPlaylist')
              : t(context.type === 'album' ? 'hide.album' : 'hide.playlist')}
          </button>
        )}
        <button className="sheet__item" onClick={act(() => void setDisliked(client, track, !disliked))}>
          <IconDislike /> {disliked ? t('dislike.remove') : t('dislike.add')}
        </button>
        <button className="sheet__item" onClick={act(() => setExcluded(track.id, !excluded))}>
          <IconExclude /> {excluded ? t('exclude.remove') : t('exclude.add')}
        </button>
        {playlistId && access?.canEdit && track.playlistItemId && (
          <button
            className="sheet__item"
            onClick={act(async () => {
              try {
                await client.removeFromPlaylist(playlistId, [track.playlistItemId!]);
                refetch(`playlist:${playlistId}`);
                refetch(LIBRARY_KEY);
                refetch('playlists');
                toast(t('playlist.removed'));
              } catch {
                toast(t('playlist.saveError'));
              }
            })}
          >
            <IconRemove /> {t('playlist.removeTrack')}
          </button>
        )}
        {queueIndex !== undefined && queueIndex !== player.index && (
          <button className="sheet__item" onClick={act(() => void player.removeAt(queueIndex))}>
            <IconClose /> {t('menu.removeFromQueue')}
          </button>
        )}
      </div>
    </div>
  );
}
