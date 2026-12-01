import { useEffect } from 'react';
import { CollectionDownloadButton } from '../components/Actions';
import { ActionRow, DetailHero, ErrorPage, LoadingPage } from '../components/Detail';
import { TrackRow } from '../components/TrackRow';
import { useClient } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { getOfflineCollection } from '../../state/downloads';
import { usePlayer } from '../../state/player';
import { markOpened } from '../../state/settings';
import { formatLongDuration, plural } from '../../core/format';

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

  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data) return <LoadingPage />;

  const { playlist, tracks } = data;
  const total = tracks.reduce((s, t) => s + t.durationMs, 0);
  const source = { type: 'playlist' as const, id: playlist.id, name: playlist.name };
  const isCurrent = player.source?.type === 'playlist' && player.source.id === playlist.id;
  const image = playlist.imageTag ? client.imageUrl(playlist.id, playlist.imageTag, 700) : undefined;

  return (
    <div className="page page--detail">
      <DetailHero
        image={image}
        colorSource={playlist.imageTag ? client.imageUrl(playlist.id, playlist.imageTag, 160) : undefined}
        title={playlist.name}
        meta={
          <>
            Playlist · {plural(tracks.length, 'titre', 'titres')} · {formatLongDuration(total)}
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
              subtitle: `Playlist · ${tracks.length} titres`,
              imageId: playlist.imageTag ? playlist.id : tracks[0]?.imageId,
              imageTag: playlist.imageTag ?? tracks[0]?.imageTag,
              playlist,
            }}
            tracks={tracks}
          />
        }
      />
      <div className="track-list">
        {tracks.map((t, i) => (
          <TrackRow key={`${t.id}-${i}`} track={t} onPlay={() => void player.playTracks(tracks, i, { source })} />
        ))}
        {tracks.length === 0 && <p className="empty">Cette playlist est vide.</p>}
      </div>
    </div>
  );
}
