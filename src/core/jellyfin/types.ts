export interface Session {
  serverUrl: string;
  serverName: string;
  userId: string;
  userName: string;
  token: string;
  deviceId: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  albumArtist?: string;
  album: string;
  albumId?: string;
  durationMs: number;
  imageId?: string;
  imageTag?: string;
  trackNumber?: number;
  discNumber?: number;
  isFavorite?: boolean;
  /** « Je n'aime pas » enregistré sur le serveur (note Jellyfin `Likes = false`). */
  disliked?: boolean;
  genres?: string[];
  playCount?: number;
  year?: number;
  /** Gain de normalisation calculé par Jellyfin 10.9+ (dB). */
  gainDb?: number;
  /** Codec audio (flac, mp3, aac, alac…) pour choisir lecture directe ou transcodage. */
  codec?: string;
  container?: string;
  /** Débit du flux audio d'origine (bit/s), pour estimer la taille d'un téléchargement. */
  bitrate?: number;
  /** Identifiant de l'entrée dans une playlist (pour la retirer ou la déplacer). */
  playlistItemId?: string;
}

export interface Album {
  id: string;
  name: string;
  artist: string;
  artistId?: string;
  year?: number;
  imageTag?: string;
  isFavorite?: boolean;
  trackCount?: number;
  durationMs?: number;
  genres?: string[];
}

export interface Artist {
  id: string;
  name: string;
  imageTag?: string;
  backdropTag?: string;
  isFavorite?: boolean;
  albumCount?: number;
  overview?: string;
}

export interface Playlist {
  id: string;
  name: string;
  imageTag?: string;
  trackCount?: number;
  durationMs?: number;
}

export interface Genre {
  id: string;
  name: string;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type AlbumSort = 'recent' | 'released' | 'name' | 'artist' | 'year' | 'random';
