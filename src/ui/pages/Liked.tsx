import { CollectionDownloadButton } from '../components/Actions';
import { ActionRow, ErrorPage, LoadingPage, TopBar } from '../components/Detail';
import { IconHeart } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';
import { useNetwork } from '../../platform/network';
import { useClient } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { getOfflineCollection } from '../../state/downloads';
import { usePlayer } from '../../state/player';
import { formatLongDuration } from '../../core/format';
import { t } from '../../i18n';

const LIKED_ID = 'liked';

export function LikedPage() {
  const client = useClient();
  const player = usePlayer();
  const net = useNetwork();
  const { data, error, reload } = useQuery('favorites:tracks', async () => {
    try {
      return await client.tracks({ favorites: true, sort: 'DateCreated', order: 'Descending', limit: 2000 });
    } catch (e) {
      const off = getOfflineCollection(LIKED_ID);
      if (off) return { items: off.tracks, total: off.tracks.length };
      throw e;
    }
  });

  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data) return <LoadingPage />;

  const tracks = data.items;
  const total = tracks.reduce((s, tr) => s + tr.durationMs, 0);
  const source = { type: 'favorites' as const, name: t('liked.title') };
  const isCurrent = player.source?.type === 'favorites';

  return (
    <div className="page page--detail">
      <TopBar title={t('liked.title')} color="var(--brand-raspberry)" />
      <header className="hero hero--liked">
        <span className="liked-tile liked-tile--hero">
          <IconHeart filled size={72} />
        </span>
        <h1 className="hero__title">{t('liked.title')}</h1>
        <div className="hero__meta">
          {t('common.tracks', { n: tracks.length })} · {formatLongDuration(total)}
          {!net.connected && ` · ${t('network.offline')}`}
        </div>
      </header>
      <ActionRow
        isCurrentSource={isCurrent}
        onPlay={() => void player.playTracks(tracks, 0, { source })}
        onShuffle={() => void player.playTracks(tracks, 0, { source, shuffle: true })}
        left={
          <CollectionDownloadButton
            collection={{ id: LIKED_ID, type: 'liked', name: t('liked.title'), subtitle: t('common.playlist') }}
            tracks={tracks}
          />
        }
      />
      <div className="track-list">
        {tracks.map((tr, i) => (
          <TrackRow key={tr.id} track={tr} onPlay={() => void player.playTracks(tracks, i, { source })} />
        ))}
        {!tracks.length && <p className="empty">{t('liked.empty')}</p>}
      </div>
    </div>
  );
}
