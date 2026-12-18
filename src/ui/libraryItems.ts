import type { JellyfinClient } from '../core/jellyfin/client';
import type { Album, Artist, Playlist } from '../core/jellyfin/types';
import { hiddenPlaylists, openedAt } from '../state/settings';
import { locale, t } from '../i18n';

/**
 * « Ma bibliothèque » : Titres likés, playlists, albums et artistes aimés.
 * Partagée par la page Bibliothèque et le mode voiture (même cache, mêmes épingles).
 */
export const LIBRARY_KEY = 'library';

export interface LibraryData {
  playlists: Playlist[];
  albums: Album[];
  artists: Artist[];
  likedCount: number;
}

export async function loadMyLibrary(client: JellyfinClient): Promise<LibraryData> {
  const [playlists, albums, artists, liked] = await Promise.all([
    client.playlists(),
    client.albums({ favorites: true, sort: 'name', limit: 1000 }),
    client.favoriteArtists(),
    client.tracks({ favorites: true, limit: 1 }),
  ]);
  const hidden = new Set(hiddenPlaylists());
  return {
    playlists: playlists.filter((p) => !hidden.has(p.id)),
    albums: albums.items,
    artists,
    likedCount: liked.total,
  };
}

/** Élément affiché dans la bibliothèque (liste ou grille). */
export interface Item {
  key: string;
  kind: 'liked' | 'playlist' | 'album' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  image?: string;
  round?: boolean;
  date: number;
}

export function libraryItems(data: LibraryData, client: JellyfinClient, only?: 'playlist'): Item[] {
  const out: Item[] = [
    {
      key: 'liked',
      kind: 'liked',
      id: 'liked',
      title: t('liked.title'),
      subtitle: `${t('common.playlist')} · ${t('common.tracks', { n: data.likedCount })}`,
      date: Number.MAX_SAFE_INTEGER,
    },
    ...data.playlists.map<Item>((p) => ({
      key: `playlist:${p.id}`,
      kind: 'playlist',
      id: p.id,
      title: p.name,
      subtitle: `${t('common.playlist')}${p.trackCount ? ` · ${t('common.tracks', { n: p.trackCount })}` : ''}`,
      image: p.imageTag ? client.imageUrl(p.id, p.imageTag, 160) : undefined,
      date: openedAt(p.id),
    })),
  ];
  if (only !== 'playlist') {
    out.push(
      ...data.albums.map<Item>((a) => ({
        key: `album:${a.id}`,
        kind: 'album',
        id: a.id,
        title: a.name,
        subtitle: `${t('common.album')} · ${a.artist}`,
        image: client.imageUrl(a.id, a.imageTag, 160),
        date: openedAt(a.id),
      })),
      ...data.artists.map<Item>((a) => ({
        key: `artist:${a.id}`,
        kind: 'artist',
        id: a.id,
        title: a.name,
        subtitle: t('common.artist'),
        image: a.imageTag ? client.imageUrl(a.id, a.imageTag, 160) : undefined,
        round: true,
        date: openedAt(a.id),
      })),
    );
  }
  return out;
}

export function sortItems(items: Item[], sort: 'recent' | 'name', pins: string[]) {
  const pinned = items.filter((i) => pins.includes(i.key)).sort((a, b) => pins.indexOf(a.key) - pins.indexOf(b.key));
  const rest = items.filter((i) => !pins.includes(i.key));
  rest.sort((a, b) => (sort === 'name' ? a.title.localeCompare(b.title, locale()) : b.date - a.date));
  return [...pinned, ...rest];
}
