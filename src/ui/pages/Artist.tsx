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
import { plural } from '../../core/format';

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
      toast('Impossible de charger les titres');
    }
  };

  return (
    <div className="page page--detail">
      <DetailHero
        round
        image={artist.imageTag ? client.imageUrl(artist.id, artist.imageTag, 700) : undefined}
        colorSource={artist.imageTag ? client.imageUrl(artist.id, artist.imageTag, 160) : undefined}
        title={artist.name}
        meta={plural(albums.length, 'album', 'albums')}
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
                    source: { type: 'mix', id: artist.id, name: `Radio ${artist.name}` },
                  });
                } catch {
                  toast('Radio indisponible');
                }
              }}
            >
              Radio
            </button>
          </>
        }
      />

      {topTracks.length > 0 && (
        <section className="section">
          <h2>Titres populaires</h2>
          <div className="track-list">
            {top.map((t, i) => (
              <TrackRow
                key={t.id}
                track={t}
                subtitle={t.album}
                onPlay={() => void player.playTracks(topTracks, i, { source })}
              />
            ))}
          </div>
          {topTracks.length > 5 && (
            <button className="pill pill--ghost" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Afficher moins' : 'Afficher plus'}
            </button>
          )}
        </section>
      )}

      <section className="section">
        <h2>Discographie</h2>
        <div className="grid">
          {albums.map((a) => (
            <AlbumCard key={a.id} album={a} subtitle={a.year ? String(a.year) : 'Album'} />
          ))}
        </div>
      </section>

      {artist.overview && (
        <section className="section">
          <h2>À propos</h2>
          <p className={`bio ${bioOpen ? 'is-open' : ''}`} onClick={() => setBioOpen((v) => !v)}>
            {artist.overview}
          </p>
        </section>
      )}
    </div>
  );
}
