import type { ReactNode } from 'react';
import type { Album, Artist, Playlist } from '../../core/jellyfin/types';
import { navigate } from '../router';
import { useClient } from '../../state/auth';
import { Cover } from './Cover';
import { t } from '../../i18n';

export function AlbumCard({ album, subtitle }: { album: Album; subtitle?: string }) {
  const client = useClient();
  return (
    <button className="card" onClick={() => navigate(`/album/${album.id}`)}>
      <Cover src={client.imageUrl(album.id, album.imageTag, 360)} alt={album.name} />
      <span className="card__title">{album.name}</span>
      <span className="card__sub">{subtitle ?? album.artist}</span>
    </button>
  );
}

export function ArtistCard({ artist }: { artist: Artist }) {
  const client = useClient();
  return (
    <button className="card card--artist" onClick={() => navigate(`/artist/${artist.id}`)}>
      <Cover
        round
        src={artist.imageTag ? client.imageUrl(artist.id, artist.imageTag, 360) : undefined}
        alt={artist.name}
      />
      <span className="card__title">{artist.name}</span>
      <span className="card__sub">{t('common.artist')}</span>
    </button>
  );
}

export function PlaylistCard({ playlist }: { playlist: Playlist }) {
  const client = useClient();
  return (
    <button className="card" onClick={() => navigate(`/playlist/${playlist.id}`)}>
      <Cover
        src={playlist.imageTag ? client.imageUrl(playlist.id, playlist.imageTag, 360) : undefined}
        alt={playlist.name}
      />
      <span className="card__title">{playlist.name}</span>
      <span className="card__sub">
        {playlist.trackCount ? t('common.tracks', { n: playlist.trackCount }) : t('common.playlist')}
      </span>
    </button>
  );
}

export function Shelf({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="shelf">
      <div className="shelf__head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="shelf__row">{children}</div>
    </section>
  );
}

export function SkeletonRow({ count = 4 }: { count?: number }) {
  return (
    <div className="shelf__row">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card card--skeleton">
          <div className="cover skeleton" />
          <span className="skeleton skeleton--text" />
          <span className="skeleton skeleton--text short" />
        </div>
      ))}
    </div>
  );
}
