import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Track } from '../../core/jellyfin/types';
import { pushOverlay } from '../overlays';
import { navigate } from '../router';
import { useClient } from '../../state/auth';
import { setFavoriteOverride, useFavorite } from '../../state/favorites';
import { usePlayer } from '../../state/player';
import { toast } from '../../state/toast';
import { downloadTracks, removeTrack, useTrackDownload } from '../../state/downloads';
import { openAddToPlaylist } from './Actions';
import { Cover } from './Cover';
import {
  IconAlbum,
  IconArtist,
  IconClose,
  IconDownload,
  IconDownloaded,
  IconHeart,
  IconPlayNext,
  IconPlaylistAdd,
  IconPlus,
  IconRadio,
} from './Icons';

/* ------------------------------------------------------------ store global */

interface MenuState {
  track: Track;
  queueIndex?: number;
}
let menu: MenuState | null = null;
const subs = new Set<() => void>();

export function openTrackMenu(track: Track, queueIndex?: number) {
  menu = { track, queueIndex };
  subs.forEach((s) => s());
}

function closeMenu() {
  menu = null;
  subs.forEach((s) => s());
}

/* ------------------------------------------------------------ bouton favori */

export function FavoriteButton({ id, initial, size = 24 }: { id: string; initial?: boolean; size?: number }) {
  const client = useClient();
  const fav = useFavorite(id, initial);
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`icon-btn ${fav ? 'is-active' : ''}`}
      aria-label={fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        setFavoriteOverride(id, !fav);
        try {
          await client.setFavorite(id, !fav);
          toast(!fav ? 'Ajouté aux favoris' : 'Retiré des favoris');
        } catch {
          setFavoriteOverride(id, fav);
          toast('Impossible de modifier les favoris');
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

  useEffect(() => {
    if (!state) return;
    return pushOverlay(closeMenu);
  }, [state]);

  if (!state) return null;
  const { track, queueIndex } = state;

  const act = (fn: () => void) => () => {
    closeMenu();
    fn();
  };

  return (
    <div className="sheet-backdrop" onClick={closeMenu}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Actions">
        <div className="sheet__grip" />
        <div className="sheet__head">
          <Cover src={client.imageUrl(track.imageId, track.imageTag, 120)} className="cover--sm" />
          <div className="sheet__titles">
            <strong>{track.title}</strong>
            <span>{track.artist}</span>
          </div>
          <button className="icon-btn" onClick={closeMenu} aria-label="Fermer">
            <IconClose />
          </button>
        </div>
        <button className="sheet__item" onClick={act(() => void player.playNext([track]))}>
          <IconPlayNext /> Lire ensuite
        </button>
        <button className="sheet__item" onClick={act(() => void player.addToQueue([track]))}>
          <IconPlaylistAdd /> Ajouter à la file d'attente
        </button>
        <button
          className="sheet__item"
          onClick={act(async () => {
            setFavoriteOverride(track.id, !fav);
            try {
              await client.setFavorite(track.id, !fav);
              toast(!fav ? 'Ajouté aux favoris' : 'Retiré des favoris');
            } catch {
              setFavoriteOverride(track.id, fav);
              toast('Impossible de modifier les favoris');
            }
          })}
        >
          <IconHeart filled={fav} /> {fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        </button>
        <button className="sheet__item" onClick={act(() => openAddToPlaylist([track]))}>
          <IconPlus /> Ajouter à une playlist
        </button>
        {dl?.state === 'done' ? (
          <button className="sheet__item" onClick={act(() => void removeTrack(track.id))}>
            <IconDownloaded className="accent" /> Supprimer le téléchargement
          </button>
        ) : (
          <button className="sheet__item" onClick={act(() => void downloadTracks(client, [track]))}>
            <IconDownload /> Télécharger
          </button>
        )}
        <button
          className="sheet__item"
          onClick={act(async () => {
            try {
              const mix = (await client.instantMix(track.id, 50)).filter((m) => m.id !== track.id);
              await player.playTracks([track, ...mix], 0, { source: { type: 'mix', name: `Radio · ${track.title}` } });
            } catch {
              toast('Radio indisponible');
            }
          })}
        >
          <IconRadio /> Lancer la radio
        </button>
        {track.albumId && (
          <button className="sheet__item" onClick={act(() => navigate(`/album/${track.albumId}`))}>
            <IconAlbum /> Voir l'album
          </button>
        )}
        {track.artistId && (
          <button className="sheet__item" onClick={act(() => navigate(`/artist/${track.artistId}`))}>
            <IconArtist /> Voir l'artiste
          </button>
        )}
        {queueIndex !== undefined && queueIndex !== player.index && (
          <button className="sheet__item" onClick={act(() => void player.removeAt(queueIndex))}>
            <IconClose /> Retirer de la file
          </button>
        )}
      </div>
    </div>
  );
}
