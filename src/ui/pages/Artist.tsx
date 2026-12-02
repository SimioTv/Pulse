import { useEffect, useState } from 'react';
import { AlbumCard } from '../components/Cards';
import { ActionRow, DetailHero, ErrorPage, LoadingPage } from '../components/Detail';
import { FavoriteButton } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { useClient } from '../../state/auth';
import { useQuery } from '../../state/cache';
import { usePlayer } from '../../state/player';
import { markOpened } from '../../state/settings';
import { toast } from '../../state/toast';
import { t } from '../../i18n';

export function ArtistPage({ id }: { id: string }) {
  const client = useClient();
  const player = usePlayer();
  const { data, error, reload } = useQuery(`artist:${id}`, () => client.artist(id));
  const [showAll, setShowAll] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  useEffect(() => markOpened(id), [id]);

  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data) return <LoadingPage />;

  const { artist, albums, topTracks } = data;
  const source = { type: 'artist' as const, id: artist.id, name: artist.name };
  const isCurrent = player.source?.type === 'artist' && player.source.id === artist.id;
  const top = showAll ? topTracks : topTracks.slice(0, 5);

  const playAll = async (shuffle: boolean) => {
    try {
      const tracks = await client.artistTracks(artist.id, shuffle);
      await player.playTracks(tracks, 0, { source, shuffle });
    } catch {
      toast(t('artist.loadError'));
    }
  };

  return (
    <div className="page page--detail">
      <DetailHero
        round
        image={artist.imageTag ? client.imageUrl(artist.id, artist.imageTag, 700) : undefined}
        colorSource={artist.imageTag ? client.imageUrl(artist.id, artist.imageTag, 160) : undefined}
        title={artist.name}
        meta={t('common.albums', { n: albums.length })}
      />
      <ActionRow
        isCurrentSource={isCurrent}
        onPlay={() => void playAll(false)}
        onShuffle={() => void playAll(true)}
        left={
          <>
            <FavoriteButton id={artist.id} initial={artist.isFavorite} size={28} />
            <button
              className="pill pill--small"
              onClick={async () => {
                try {
                  const mix = await client.instantMix(artist.id, 80);
                  await player.playTracks(mix, 0, {
                    source: { type: 'mix', id: artist.id, name: t('home.radioName', { name: artist.name }) },
                  });
                } catch {
                  toast(t('menu.radioUnavailable'));
                }
              }}
            >
              {t('home.radioShort')}
            </button>
          </>
        }
      />

      {topTracks.length > 0 && (
        <section className="section">
          <h2>{t('artist.popular')}</h2>
          <div className="track-list">
            {top.map((tr, i) => (
              <TrackRow
                key={tr.id}
                track={tr}
                subtitle={tr.album}
                onPlay={() => void player.playTracks(topTracks, i, { source })}
              />
            ))}
          </div>
          {topTracks.length > 5 && (
            <button className="pill pill--ghost" onClick={() => setShowAll((v) => !v)}>
              {showAll ? t('common.showLess') : t('common.showMore')}
            </button>
          )}
        </section>
      )}

      <section className="section">
        <h2>{t('artist.discography')}</h2>
        <div className="grid">
          {albums.map((a) => (
            <AlbumCard key={a.id} album={a} subtitle={a.year ? String(a.year) : t('common.album')} />
          ))}
        </div>
      </section>

      {artist.overview && (
        <section className="section">
          <h2>{t('settings.about')}</h2>
          <p className={`bio ${bioOpen ? 'is-open' : ''}`} onClick={() => setBioOpen((v) => !v)}>
            {artist.overview}
          </p>
        </section>
      )}
    </div>
  );
}
