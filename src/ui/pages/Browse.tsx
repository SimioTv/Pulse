import { useState } from 'react';
import type { Artist } from '../../core/jellyfin/types';
import { AlbumCard } from '../components/Cards';
import { Cover } from '../components/Cover';
import { ErrorPage, LoadingPage, TopBar } from '../components/Detail';
import { IconSearch } from '../components/Icons';
import { navigate } from '../router';
import { useClient } from '../../state/auth';
import { invalidate, useQuery } from '../../state/cache';
import { setFavoriteOverride, useFavorite } from '../../state/favorites';
import { toast } from '../../state/toast';
import { t } from '../../i18n';

/** « Ajouter des artistes » : suivre (= mettre en favori Jellyfin) des artistes de la bibliothèque. */
export function BrowseArtistsPage() {
  const client = useClient();
  const [filter, setFilter] = useState('');
  const { data, error, reload } = useQuery('browse:artists', async () => (await client.artists({ limit: 5000 })).items);

  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data) return <LoadingPage />;
  const f = filter.trim().toLowerCase();
  const list = f ? data.filter((a) => a.name.toLowerCase().includes(f)) : data;

  return (
    <div className="page page--detail">
      <TopBar title={t('library.addArtists')} color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>{t('library.addArtists')}</h1>
      </header>
      <p className="muted">{t('browse.followedHint')}</p>
      <div className="search-box search-box--dark">
        <IconSearch size={20} />
        <input placeholder={t('browse.filter')} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      <div className="list">
        {list.map((a) => (
          <FollowRow key={a.id} artist={a} />
        ))}
      </div>
    </div>
  );
}

function FollowRow({ artist }: { artist: Artist }) {
  const client = useClient();
  const fav = useFavorite(artist.id, artist.isFavorite);
  return (
    <div className="list-row">
      <button className="list-row__main" onClick={() => navigate(`/artist/${artist.id}`)}>
        <Cover
          round
          src={artist.imageTag ? client.imageUrl(artist.id, artist.imageTag, 120) : undefined}
          className="cover--sm"
        />
        <div className="list-row__body">
          <span className="list-row__title">{artist.name}</span>
          <span className="list-row__sub">{t('common.artist')}</span>
        </div>
      </button>
      <button
        className={`pill pill--small ${fav ? 'pill--on' : ''}`}
        onClick={async () => {
          setFavoriteOverride(artist.id, !fav);
          try {
            await client.setFavorite(artist.id, !fav);
            invalidate('library');
          } catch {
            setFavoriteOverride(artist.id, fav);
            toast(t('error.action'));
          }
        }}
      >
        {fav ? t('browse.following') : t('browse.follow')}
      </button>
    </div>
  );
}

/** Albums d'un genre (depuis Rechercher). */
export function GenrePage({ id, name }: { id: string; name: string }) {
  const client = useClient();
  const { data, error, reload } = useQuery(`genre:${id}`, () => client.albumsByGenre(id));
  if (error && !data) return <ErrorPage message={error} onRetry={reload} />;
  if (!data) return <LoadingPage />;
  return (
    <div className="page page--detail">
      <TopBar title={name} color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>{name}</h1>
      </header>
      <p className="muted">{data.length} albums</p>
      <div className="grid">
        {data.map((a) => (
          <AlbumCard key={a.id} album={a} />
        ))}
      </div>
    </div>
  );
}
