import { useHiddenIn } from '../../state/likes';
import { useEffect } from 'react';
import { CollectionDownloadButton } from '../components/Actions';
import { IconMore } from '../components/Icons';
import { openPlaylistMenu } from '../components/PlaylistMenu';
import { ActionRow, DetailHero, ErrorPage, LoadingPage } from '../components/Detail';
import { TrackRow } from '../components/TrackRow';
import { useClient } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { getOfflineCollection } from '../../state/downloads';
import { usePlayer } from '../../state/player';
import { markOpened } from '../../state/settings';
import { formatLongDuration } from '../../core/format';
import { t } from '../../i18n';

export function PlaylistPage({ id }: { id: string }) {
  const client = useClient();
  const player = usePlayer();
  const { data, error, reload } = useQuery(`playlist:${id}`, async () => {
    try {
      return await client.playlist(id);
    } catch (e) {
      const off = getOfflineCollection(id);
      if (off?.collection.playlist) return { playlist: off.collection.playlist, tracks: off.tracks };
      throw e;
    }
  });
  useEffect(() => markOpened(id), [id]);
  const hidden = useHiddenIn({ type: 'playlist', id });

  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data) return <LoadingPage />;

  const { playlist, tracks } = data;
  const total = tracks.reduce((s, tr) => s + tr.durationMs, 0);
  const source = { type: 'playlist' as const, id: playlist.id, name: playlist.name };
  const context = { type: 'playlist' as const, id: playlist.id };
  const isCurrent = player.source?.type === 'playlist' && player.source.id === playlist.id;
  const image = playlist.imageTag ? client.imageUrl(playlist.id, playlist.imageTag, 700) : undefined;

  return (
    <div className="page page--detail">
      <DetailHero
        image={image}
        colorSource={playlist.imageTag ? client.imageUrl(playlist.id, playlist.imageTag, 160) : undefined}
        title={playlist.name}
        actions={
          <button
            className="icon-btn topbar__more"
            onClick={() => openPlaylistMenu(playlist, tracks)}
            aria-label={t('playlist.options')}
          >
            <IconMore />
          </button>
        }
        meta={
          <>
            {t('common.playlist')} · {t('common.tracks', { n: tracks.length })} · {formatLongDuration(total)}
          </>
        }
      />
      <ActionRow
        isCurrentSource={isCurrent}
        onPlay={() => void player.playTracks(tracks, 0, { source })}
        onShuffle={() => void player.playTracks(tracks, 0, { source, shuffle: true })}
        left={
          <CollectionDownloadButton
            collection={{
              id: playlist.id,
              type: 'playlist',
              name: playlist.name,
              subtitle: `${t('common.playlist')} · ${t('common.tracks', { n: tracks.length })}`,
              imageId: playlist.imageTag ? playlist.id : tracks[0]?.imageId,
              imageTag: playlist.imageTag ?? tracks[0]?.imageTag,
              playlist,
            }}
            tracks={tracks}
          />
        }
      />
      <div className="track-list">
        {tracks.map((tr, i) => (
          <TrackRow
            key={`${tr.id}-${i}`}
            track={tr}
            context={context}
            hidden={hidden.has(tr.id)}
            onPlay={() => void player.playTracks(tracks, i, { source })}
          />
        ))}
        {tracks.length === 0 && <p className="empty">{t('playlist.empty')}</p>}
      </div>
    </div>
  );
}
