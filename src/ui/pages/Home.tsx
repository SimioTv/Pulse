import { yearRecapWeek } from '../../core/recap';
import { prepareMix, suggest, takeMix } from '../../state/taste';
import { isDisliked } from '../../state/likes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Artist, Track } from '../../core/jellyfin/types';
import { Avatar } from '../components/Actions';
import { AlbumCard, ArtistCard, HScroll, PlaylistCard, Shelf, SkeletonRow } from '../components/Cards';
import { Cover } from '../components/Cover';
import { IconCar, IconHeart, IconMore, IconOffline, IconChart, IconShuffle } from '../components/Icons';
import { resumeCarMode, useCarPaused } from '../../state/car';
import { FEATURES } from '../../platform/features';
import { useRefreshHandler } from '../elastic';
import { openTrackMenu } from '../components/TrackMenu';
import { useNetwork } from '../../platform/network';
import { navigate, tabResets } from '../router';
import { useClient } from '../../state/auth';
import { invalidate, useQuery } from '../../state/cache';
import { useOfflineLibrary } from '../../state/downloads';
import { usePlayer } from '../../state/player';
import { toast } from '../../state/toast';
import { hiddenPlaylists } from '../../state/settings';
import { t } from '../../i18n';

type Filter = 'all' | 'albums' | 'artists';
let lastFilter: Filter = 'all';
tabResets.add((tab) => {
  if (tab === 'home') lastFilter = 'all';
});

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: t('library.all') },
  { id: 'albums', label: t('library.albums') },
  { id: 'artists', label: t('library.artists') },
];

export function HomePage() {
  const net = useNetwork();
  const [filter, setFilterState] = useState<Filter>(lastFilter);
  const [round, setRound] = useState(0);

  // Tirer vers le bas en haut de l'accueil : nouvelles recommandations.
  const refresh = useCallback(async () => {
    invalidate('home:');
    setRound((r) => r + 1);
    await new Promise((r) => setTimeout(r, 700));
    toast(t('home.renewed'));
  }, []);
  useRefreshHandler(refresh);
  const setFilter = (f: Filter) => {
    lastFilter = f;
    setFilterState(f);
  };

  return (
    <div className="page page--home">
      <header className="home-head">
        <Avatar />
        <div className="chips chips--inline">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={`chip ${filter === f.id ? 'is-active' : ''}`}
              onClick={() => setFilter(filter === f.id && f.id !== 'all' ? 'all' : f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <CarBack />
      </header>
      {net.connected ? <OnlineHome key={round} filter={filter} /> : <OfflineHome />}
    </div>
  );
}

/** Mode voiture en pause : pastille discrète pour y revenir. */
function CarBack() {
  const device = useCarPaused();
  if (!device || !FEATURES.car) return null;
  return (
    <button className="car-back" onClick={resumeCarMode} aria-label={t('car.back')} title={t('car.back')}>
      <IconCar size={18} />
      <span>{device}</span>
    </button>
  );
}

/* ------------------------------------------------------------ en ligne */

function OnlineHome({ filter }: { filter: Filter }) {
  // Du 31 décembre au 7 janvier : le récap de l'année est mis en avant.
  const yearWeek = yearRecapWeek(new Date());
  const client = useClient();
  const player = usePlayer();
  const show = (f: Filter) => filter === 'all' || filter === f;
  const [seed, setSeed] = useState(() => Math.random());
  const pagerRef = useRef<HTMLDivElement>(null);

  const recentPlayed = useQuery('home:recentPlayed', () => client.recentlyPlayedAlbums(16));
  const recentAdded = useQuery('home:recentAdded', () => client.albums({ sort: 'recent', limit: 16 }));
  const random = useQuery('home:random', () => client.albums({ sort: 'random', limit: 16 }));
  const mostPlayed = useQuery('home:mostPlayed', () =>
    client.tracks({ sort: 'PlayCount', order: 'Descending', limit: 24, played: true }),
  );
  const favTracks = useQuery('home:favTracks', () => client.tracks({ favorites: true, sort: 'Random', limit: 12 }));
  const released = useQuery('home:released', () => client.albums({ sort: 'released', limit: 16 }));
  // Découvertes : tirées au hasard puis classées selon tes goûts (sans les titres « je n'aime pas »).
  const deepCuts = useQuery('home:deepCuts', async () => ({
    items: await suggest(client, (await client.tracks({ sort: 'Random', limit: 80 })).items, 12),
  }));
  const favAlbums = useQuery('home:favAlbums', () => client.albums({ favorites: true, sort: 'random', limit: 16 }));
  const topArtists = useQuery('home:topArtists', () => client.topArtists(12));
  // Playlists masquées dans la bibliothèque : masquées ici aussi.
  const playlists = useQuery('playlists', async () => {
    const hidden = new Set(hiddenPlaylists());
    return (await client.playlists()).filter((p) => !hidden.has(p.id));
  });

  // « Lancer la lecture » : tes titres les plus écoutés, complétés par des favoris au hasard.
  const quickTracks = useMemo(() => {
    // Mélange différent à chaque actualisation : quelques incontournables, des favoris et des découvertes.
    const score = (id: string) => {
      let h = Math.floor(seed * 2 ** 31);
      for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
      return h;
    };
    const top = [...(mostPlayed.data?.items ?? [])].sort((a, b) => score(a.id) - score(b.id)).slice(0, 6);
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const tr of [...top, ...(favTracks.data?.items ?? []), ...(deepCuts.data?.items ?? [])]) {
      if (seen.has(tr.id) || isDisliked(tr.id, tr.disliked)) continue;
      seen.add(tr.id);
      out.push(tr);
      if (out.length >= 15) break;
    }
    return out;
  }, [mostPlayed.data, favTracks.data, deepCuts.data, seed]);

  // « Renouveler » : nouveau mélange de cette section seulement (la page entière : tirer vers le bas).
  const [renewing, setRenewing] = useState(false);
  const renewQuick = async () => {
    if (renewing) return;
    setRenewing(true);
    invalidate('home:mostPlayed');
    invalidate('home:favTracks');
    invalidate('home:deepCuts');
    try {
      await Promise.all([mostPlayed.reload(), favTracks.reload(), deepCuts.reload()]);
      setSeed(Math.random());
      pagerRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
    } finally {
      setRenewing(false);
    }
  };

  const quick = useMemo(() => {
    const albums = recentPlayed.data?.length ? recentPlayed.data : (recentAdded.data?.items ?? []);
    return albums.slice(0, 7);
  }, [recentPlayed.data, recentAdded.data]);

  // Le mix aléatoire se prépare en arrière-plan, une fois l'Accueil chargé : il démarre sans attendre.
  useEffect(() => {
    const id = setTimeout(() => prepareMix(client), 1500);
    return () => clearTimeout(id);
  }, [client]);

  const mix = async () => {
    try {
      const tracks = await takeMix(client);
      await player.playTracks(tracks, 0, { source: { type: 'mix', name: t('home.randomMix') } });
    } catch {
      toast(t('home.mixError'));
    }
  };

  return (
    <>
      {filter === 'all' && (
        <div className="quick-grid">
          <button className="quick" onClick={() => navigate('/liked')}>
            <span className="liked-tile liked-tile--sm">
              <IconHeart filled size={22} />
            </span>
            <span>{t('liked.title')}</span>
          </button>
          {quick.map((a) => (
            <button key={a.id} className="quick" onClick={() => navigate(`/album/${a.id}`)}>
              <Cover src={client.imageUrl(a.id, a.imageTag, 140)} className="cover--quick" />
              <span>{a.name}</span>
            </button>
          ))}
        </div>
      )}

      {filter === 'all' && quickTracks.length > 0 && (
        <section className="section">
          <p className="section__kicker">{t('home.basedOnListening')}</p>
          <div className="shelf__head">
            <h2>{t('home.jumpBackIn')}</h2>
            <button className="link small" onClick={() => void renewQuick()} disabled={renewing}>
              {t('home.renew')}
            </button>
          </div>
          <HScroll className="pager" scrollRef={pagerRef}>
            {quickTracks.map((tr, i) => (
              <div
                key={tr.id}
                className="pager__row"
                role="button"
                onClick={() =>
                  void player.playTracks(quickTracks, i, { source: { type: 'tracks', name: t('home.jumpBackIn') } })
                }
              >
                <Cover src={client.imageUrl(tr.imageId, tr.imageTag, 120)} className="cover--sm" />
                <div className="pager__text">
                  <span className={player.current?.id === tr.id ? 'accent' : ''}>{tr.title}</span>
                  <small>{tr.artist}</small>
                </div>
                <button
                  className="icon-btn small"
                  aria-label={t('common.moreOptions')}
                  onClick={(e) => {
                    e.stopPropagation();
                    openTrackMenu(tr);
                  }}
                >
                  <IconMore size={18} />
                </button>
              </div>
            ))}
          </HScroll>
        </section>
      )}

      {show('artists') && topArtists.data && topArtists.data.length > 0 && (
        <Shelf title={t('home.artistRadios')}>
          {topArtists.data.slice(0, 8).map((a, i, all) => (
            <RadioCard key={a.id} artist={a} friends={[all[(i + 1) % all.length], all[(i + 2) % all.length]]} />
          ))}
        </Shelf>
      )}

      {show('albums') && recentPlayed.data && recentPlayed.data.length > 0 && (
        <Shelf title={t('home.recentlyPlayed')}>
          {recentPlayed.data.map((a) => (
            <AlbumCard key={a.id} album={a} />
          ))}
        </Shelf>
      )}

      {show('albums') && (
        <Shelf title={t('home.newReleases')}>
          {released.data ? (
            released.data.items.map((a) => (
              <AlbumCard key={a.id} album={a} subtitle={`${a.year ?? ''}${a.year ? ' · ' : ''}${a.artist}`} />
            ))
          ) : (
            <SkeletonRow />
          )}
        </Shelf>
      )}

      {show('artists') && topArtists.data && topArtists.data.length > 0 && (
        <Shelf title={t('home.yourArtists')}>
          {topArtists.data.map((a) => (
            <ArtistCard key={a.id} artist={a} />
          ))}
        </Shelf>
      )}

      {filter === 'all' && playlists.data && playlists.data.length > 0 && (
        <Shelf title={t('home.yourPlaylists')}>
          {playlists.data.map((p) => (
            <PlaylistCard key={p.id} playlist={p} />
          ))}
        </Shelf>
      )}

      {show('albums') && (
        <Shelf title={t('home.recentlyAdded')}>
          {recentAdded.data ? recentAdded.data.items.map((a) => <AlbumCard key={a.id} album={a} />) : <SkeletonRow />}
        </Shelf>
      )}

      {show('albums') && favAlbums.data && favAlbums.data.items.length > 0 && (
        <Shelf title={t('home.favoriteAlbums')}>
          {favAlbums.data.items.map((a) => (
            <AlbumCard key={a.id} album={a} />
          ))}
        </Shelf>
      )}

      {filter === 'all' && (
        <button
          className={`mix-banner mix-banner--recap ${yearWeek ? 'is-event' : ''}`}
          onClick={() => navigate(yearWeek ? `/recap/${yearWeek}` : '/recap')}
        >
          <IconChart size={28} />
          <div>
            <strong>{yearWeek ? t('recap.readyYear', { year: yearWeek }) : t('recap.title')}</strong>
            <span>{yearWeek ? t('recap.yearHint') : t('recap.homeHint')}</span>
          </div>
        </button>
      )}

      {filter === 'all' && (
        <button className="mix-banner" onClick={mix}>
          <IconShuffle size={28} />
          <div>
            <strong>{t('home.randomMix')}</strong>
            <span>{t('home.randomMixHint', { n: 150 })}</span>
          </div>
        </button>
      )}

      {show('albums') && (
        <Shelf
          title={t('home.rediscover')}
          action={
            <button
              className="link small"
              onClick={() => {
                invalidate('home:random');
                void random.reload();
              }}
            >
              {t('common.refresh')}
            </button>
          }
        >
          {random.data ? random.data.items.map((a) => <AlbumCard key={a.id} album={a} />) : <SkeletonRow />}
        </Shelf>
      )}

      {recentAdded.error && !recentAdded.data && (
        <p className="empty">
          {recentAdded.error}
          <br />
          <button className="pill" onClick={() => void recentAdded.reload()}>
            {t('common.retry')}
          </button>
        </p>
      )}
    </>
  );
}

/** Carte « Radio » façon Spotify : l'artiste au centre, deux artistes proches de chaque côté. */
function RadioCard({ artist, friends }: { artist: Artist; friends: (Artist | undefined)[] }) {
  const client = useClient();
  const player = usePlayer();
  const hue = [...artist.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17);
  const img = (a?: Artist) => (a?.imageTag ? client.imageUrl(a.id, a.imageTag, 200) : undefined);
  const others = friends.filter((f): f is Artist => !!f && f.id !== artist.id);
  return (
    <div className="radio-wrap">
      <button
        className="radio-card"
        style={{ ['--hue' as string]: hue }}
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
        <span className="radio-card__label">{t('home.radioLabel')}</span>
        <div className="radio-card__faces">
          {others[0] && <Cover round src={img(others[0])} className="radio-card__side" />}
          <Cover round src={img(artist)} className="radio-card__main" />
          {others[1] && <Cover round src={img(others[1])} className="radio-card__side" />}
        </div>
        <strong className="radio-card__name">{artist.name}</strong>
      </button>
      <span className="card__sub">{[artist.name, ...others.map((o) => o.name)].join(', ')}</span>
    </div>
  );
}

/* ------------------------------------------------------------ hors ligne */

function OfflineHome() {
  const client = useClient();
  const offline = useOfflineLibrary();
  const player = usePlayer();
  return (
    <>
      <div className="offline-banner">
        <IconOffline size={22} />
        <div>
          <strong>{t('home.offline')}</strong>
          <span>{t('home.offlineHint')}</span>
        </div>
      </div>
      {offline.collections.length === 0 && offline.singles.length === 0 && (
        <p className="empty">{t('home.noDownloads')}</p>
      )}
      {offline.collections.length > 0 && (
        <section className="section">
          <h2>{t('home.downloaded')}</h2>
          <div className="grid">
            {offline.collections.map((c) => (
              <button
                key={c.id}
                className="card"
                onClick={() =>
                  navigate(
                    c.type === 'playlist' ? `/playlist/${c.id}` : c.type === 'liked' ? '/liked' : `/album/${c.id}`,
                  )
                }
              >
                {c.type === 'liked' ? (
                  <span className="liked-tile">
                    <IconHeart filled size={40} />
                  </span>
                ) : (
                  <Cover src={client.imageUrl(c.imageId, c.imageTag, 360)} />
                )}
                <span className="card__title">{c.name}</span>
                <span className="card__sub">{c.subtitle}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {offline.singles.length > 0 && (
        <button
          className="mix-banner"
          onClick={() =>
            void player.playTracks(offline.singles, 0, {
              shuffle: true,
              source: { type: 'tracks', name: t('home.downloadedTracks') },
            })
          }
        >
          <IconShuffle size={28} />
          <div>
            <strong>{t('home.downloadedTracks')}</strong>
            <span>{t('home.shuffledTracks', { n: offline.singles.length })}</span>
          </div>
        </button>
      )}
    </>
  );
}
