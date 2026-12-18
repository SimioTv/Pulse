import { useState } from 'react';
import type { Track } from '../../core/jellyfin/types';
import { navigate } from '../router';
import { useAuth, useClient } from '../../state/auth';
import { invalidate } from '../../state/cache';
import {
  downloadCollection,
  removeCollection,
  useCollectionDownload,
  useTrackDownload,
  type OfflineCollection,
} from '../../state/downloads';
import { setSleepTimer, useSleep } from '../../state/player';
import { toast } from '../../state/toast';
import { useQuery } from '../../state/cache';
import { formatTime } from '../../core/format';
import { Cover } from './Cover';
import { IconCheck, IconDownload, IconDownloaded, IconPlus } from './Icons';
import { ConfirmSheet, openSheet, PromptSheet, Sheet } from './Sheet';
import { hiddenPlaylists } from '../../state/settings';
import { t } from '../../i18n';
import { FEATURES } from '../../platform/features';

/* ------------------------------------------------------------ téléchargement d'un album / d'une playlist */

type CollectionProps = {
  collection: Omit<OfflineCollection, 'trackIds' | 'addedAt'>;
  tracks: Track[];
};

/** Bouton de téléchargement d'un album ou d'une playlist (absent sur Windows). */
export function CollectionDownloadButton(props: CollectionProps) {
  return FEATURES.downloads ? <CollectionDownload {...props} /> : null;
}

function CollectionDownload({ collection, tracks }: CollectionProps) {
  const client = useClient();
  const ids = tracks.map((tr) => tr.id);
  const st = useCollectionDownload(collection.id, ids);
  const busy = st.state === 'downloading';
  const done = st.registered && st.state === 'done';

  return (
    <button
      className={`icon-btn dl-btn ${done ? 'is-active' : ''} ${busy ? 'is-busy' : ''}`}
      aria-label={done ? t('menu.removeDownload') : t('menu.download')}
      style={busy ? { ['--pct' as string]: `${st.percent}%` } : undefined}
      onClick={() => {
        if (st.registered && (done || busy || st.state === 'partial')) {
          openSheet((close) => (
            <ConfirmSheet
              title={t('downloads.removeConfirmTitle')}
              message={t('downloads.removeConfirmMessage', { name: collection.name })}
              confirm={t('common.delete')}
              danger
              onConfirm={() => void removeCollection(collection.id)}
              onClose={close}
            />
          ));
        } else {
          void downloadCollection(client, collection, tracks);
        }
      }}
    >
      {done ? <IconDownloaded size={28} /> : <IconDownload size={28} />}
      {busy && <span className="dl-ring" />}
    </button>
  );
}

/** Petite flèche verte sur les titres disponibles hors ligne. */
export function TrackDownloadBadge({ id }: { id: string }) {
  const d = useTrackDownload(id);
  if (!d) return null;
  if (d.state === 'done') return <IconDownloaded size={14} className="track__dl" />;
  if (d.state === 'downloading' || d.state === 'queued') return <span className="track__dl-pending" />;
  return null;
}

/* ------------------------------------------------------------ playlists */

export function openCreatePlaylist(trackIds: string[] = [], afterCreate?: (id: string) => void) {
  openSheet((close) => <CreatePlaylistPrompt trackIds={trackIds} afterCreate={afterCreate} onClose={close} />);
}

function CreatePlaylistPrompt({
  trackIds,
  afterCreate,
  onClose,
}: {
  trackIds: string[];
  afterCreate?: (id: string) => void;
  onClose: () => void;
}) {
  const client = useClient();
  return (
    <PromptSheet
      title={t('playlist.new')}
      placeholder={t('playlist.namePlaceholder')}
      confirm={t('nav.create')}
      onClose={onClose}
      onSubmit={async (name) => {
        try {
          const id = await client.createPlaylist(name, trackIds);
          invalidate('playlists');
          invalidate('library');
          toast(trackIds.length ? t('playlist.addedTo', { name }) : t('playlist.created', { name }));
          if (afterCreate) afterCreate(id);
          else if (!trackIds.length) navigate(`/playlist/${id}`);
        } catch (e) {
          toast((e as Error).message || t('playlist.createError'));
        }
      }}
    />
  );
}

export function openAddToPlaylist(tracks: Track[]) {
  openSheet((close) => <AddToPlaylistSheet tracks={tracks} onClose={close} />);
}

function AddToPlaylistSheet({ tracks, onClose }: { tracks: Track[]; onClose: () => void }) {
  const client = useClient();
  const { data } = useQuery('playlists', async () => {
    const hidden = new Set(hiddenPlaylists());
    return (await client.playlists()).filter((p) => !hidden.has(p.id));
  });
  const [done, setDone] = useState<string | null>(null);
  return (
    <Sheet title={t('menu.addToPlaylist')} onClose={onClose}>
      <button
        className="sheet__item"
        onClick={() => {
          onClose();
          setTimeout(
            () =>
              openCreatePlaylist(
                tracks.map((tr) => tr.id),
                () => undefined,
              ),
            50,
          );
        }}
      >
        <span className="sheet__plus">
          <IconPlus />
        </span>
        {t('playlist.new')}
      </button>
      <div className="sheet__scroll">
        {data?.map((p) => (
          <button
            key={p.id}
            className="sheet__item"
            onClick={async () => {
              try {
                await client.addToPlaylist(
                  p.id,
                  tracks.map((tr) => tr.id),
                );
                invalidate(`playlist:${p.id}`);
                setDone(p.id);
                toast(t('playlist.addedTo', { name: p.name }));
                setTimeout(onClose, 350);
              } catch (e) {
                toast((e as Error).message || t('playlist.addError'));
              }
            }}
          >
            <Cover src={p.imageTag ? client.imageUrl(p.id, p.imageTag, 120) : undefined} className="cover--sm" />
            <span className="sheet__grow">{p.name}</span>
            {done === p.id && <IconCheck className="accent" />}
          </button>
        ))}
        {data && !data.length && <p className="sheet__message">{t('playlist.none')}</p>}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ « Créer » (onglet du bas) */

export function openCreateMenu() {
  openSheet((close) => (
    <Sheet onClose={close}>
      <button
        className="sheet__item sheet__item--big"
        onClick={() => {
          close();
          setTimeout(() => openCreatePlaylist(), 50);
        }}
      >
        <span className="sheet__round">♫</span>
        <div>
          <strong>{t('common.playlist')}</strong>
          <small>{t('create.playlistHint')}</small>
        </div>
      </button>
      <button
        className="sheet__item sheet__item--big"
        onClick={() => {
          close();
          navigate('/browse/artists');
        }}
      >
        <span className="sheet__round">
          <IconPlus />
        </span>
        <div>
          <strong>{t('create.followArtists')}</strong>
          <small>{t('create.followArtistsHint')}</small>
        </div>
      </button>
    </Sheet>
  ));
}

/* ------------------------------------------------------------ minuterie de sommeil */

export function openSleepTimer() {
  openSheet((close) => <SleepSheet onClose={close} />);
}

function SleepSheet({ onClose }: { onClose: () => void }) {
  const sleep = useSleep();
  const active = sleep.remainingMs > 0 || sleep.endOfTrack;
  const pick = (opts: { minutes?: number; endOfTrack?: boolean }, label: string) => async () => {
    await setSleepTimer(opts);
    toast(label);
    onClose();
  };
  return (
    <Sheet
      title={
        active
          ? sleep.endOfTrack
            ? t('sleep.endOfTrackActive')
            : t('sleep.stopsIn', { time: formatTime(sleep.remainingMs) })
          : t('sleep.title')
      }
      onClose={onClose}
    >
      {[5, 10, 15, 30, 45, 60, 90].map((m) => (
        <button
          key={m}
          className="sheet__item"
          onClick={pick({ minutes: m }, t('sleep.stopsIn', { time: t('time.minutes', { m }) }))}
        >
          {t('sleep.minutes', { n: m })}
        </button>
      ))}
      <button className="sheet__item" onClick={pick({ endOfTrack: true }, t('sleep.endOfTrackActive'))}>
        {t('sleep.endOfTrack')}
      </button>
      {active && (
        <button className="sheet__item danger" onClick={pick({}, t('sleep.disabled'))}>
          {t('sleep.disable')}
        </button>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------ avatar */

export function Avatar({ size = 34, onClick }: { size?: number; onClick?: () => void }) {
  const client = useClient();
  const { client: c } = useAuth();
  const [failed, setFailed] = useState(false);
  const initial = (c?.session.userName ?? '?').slice(0, 1).toUpperCase();
  return (
    <button
      className="avatar"
      style={{ width: size, height: size }}
      onClick={onClick ?? (() => navigate('/settings'))}
      aria-label={t('settings.profileAndSettings')}
    >
      {failed ? (
        <span>{initial}</span>
      ) : (
        <img src={client.userImageUrl(size * 2)} alt="" onError={() => setFailed(true)} />
      )}
    </button>
  );
}
