import { useHiddenIn } from '../../state/likes';
import { Fragment, useEffect } from 'react';
import { CollectionDownloadButton, openAddToPlaylist } from '../components/Actions';
import { IconPlaylistAdd } from '../components/Icons';
import { ActionRow, DetailHero, ErrorPage, LoadingPage } from '../components/Detail';
import { FavoriteButton } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { navigate } from '../router';
import { useClient } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { getOfflineCollection } from '../../state/downloads';
import { usePlayer } from '../../state/player';
import { markOpened } from '../../state/settings';
import { formatLongDuration } from '../../core/format';
import { t } from '../../i18n';

export function AlbumPage({ id }: { id: string }) {
  const client = useClient();
  const player = usePlayer();
  const { data, error, reload } = useQuery(`album:${id}`, async () => {
    try {
      return await client.album(id);
    } catch (e) {
      // Hors ligne : on retombe sur la copie téléchargée.
      const off = getOfflineCollection(id);
      if (off?.collection.album) return { album: off.collection.album, tracks: off.tracks };
      throw e;
    }
  });
  useEffect(() => markOpened(id), [id]);
  const hidden = useHiddenIn({ type: 'album', id });

  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data) return <LoadingPage />;

  const { album, tracks } = data;
  const total = tracks.reduce((s, tr) => s + tr.durationMs, 0);
  const multiDisc = new Set(tracks.map((tr) => tr.discNumber ?? 1)).size > 1;
  const source = { type: 'album' as const, id: album.id, name: album.name };
  const context = { type: 'album' as const, id: album.id };
  const isCurrent = player.source?.type === 'album' && player.source.id === album.id;

  return (
    <div className="page page--detail">
      <DetailHero
        image={client.imageUrl(album.id, album.imageTag, 700)}
        colorSource={client.imageUrl(album.id, album.imageTag, 160)}
        title={album.name}
        kicker={
          <button className="link" onClick={() => album.artistId && navigate(`/artist/${album.artistId}`)}>
            {album.artist}
          </button>
        }
        meta={
          <>
            {t('common.album')}
            {album.year ? ` · ${album.year}` : ''} · {t('common.tracks', { n: tracks.length })} ·{' '}
            {formatLongDuration(total)}
          </>
        }
      />
      <ActionRow
        isCurrentSource={isCurrent}
        onPlay={() => void player.playTracks(tracks, 0, { source })}
        onShuffle={() => void player.playTracks(tracks, 0, { source, shuffle: true })}
        left={
          <>
            <FavoriteButton id={album.id} initial={album.isFavorite} size={28} />
            <CollectionDownloadButton
              collection={{
                id: album.id,
                type: 'album',
                name: album.name,
                subtitle: album.artist,
                imageId: album.id,
                imageTag: album.imageTag,
                album,
              }}
              tracks={tracks}
            />
            <button
              className="icon-btn"
              aria-label={t('album.addToPlaylist')}
              title={t('album.addToPlaylist')}
              onClick={() => openAddToPlaylist(tracks)}
            >
              <IconPlaylistAdd size={26} />
            </button>
          </>
        }
      />
      <div className="track-list">
        {tracks.map((tr, i) => {
          const newDisc = multiDisc && (i === 0 || tracks[i - 1].discNumber !== tr.discNumber);
          return (
            <Fragment key={tr.id}>
              {newDisc && <h3 className="disc">{t('album.disc', { n: tr.discNumber ?? 1 })}</h3>}
              <TrackRow
                track={tr}
                showCover={false}
                number={tr.trackNumber ?? i + 1}
                subtitle={tr.artist !== album.artist ? tr.artist : undefined}
                context={context}
                hidden={hidden.has(tr.id)}
                onPlay={() => void player.playTracks(tracks, i, { source })}
              />
            </Fragment>
          );
        })}
      </div>
      {album.genres && album.genres.length > 0 && <p className="footnote">{album.genres.join(' · ')}</p>}
    </div>
  );
}
