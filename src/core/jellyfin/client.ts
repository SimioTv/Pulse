import { Capacitor } from '@capacitor/core';
import type { Album, AlbumSort, Artist, Genre, Playlist, Session, Track } from './types';
import { t } from '../../i18n';
import { parseLyrics, type Lyrics } from '../lyrics';

export const APP_NAME = 'Pulse';
/** Injectée à la compilation depuis package.json (voir vite.config.ts). */
export const APP_VERSION = __APP_VERSION__;
// Type d'appareil vu par Jellyfin (tableau de bord, sessions).
const DEVICE_NAME = typeof window !== 'undefined' && '__TAURI__' in window ? 'Windows' : 'Android';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Valeur sûre dans l'en-tête Authorization : pas de guillemets ni de retour à la ligne. */
function quote(v: string) {
  return v.replace(/["\r\n]/g, '');
}

/**
 * Chemin d'API avec segments encodés : un identifiant renvoyé par le serveur
 * ne peut pas modifier le chemin appelé (ex. « ../ » ou « ? »).
 */
function p(strings: TemplateStringsArray, ...values: unknown[]) {
  return strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(String(values[i])) : ''), '');
}

export function buildAuthHeader(deviceId: string, token?: string) {
  let h = `MediaBrowser Client="${APP_NAME}", Device="${DEVICE_NAME}", DeviceId="${quote(deviceId)}", Version="${APP_VERSION}"`;
  if (token) h += `, Token="${quote(token)}"`;
  return h;
}

/** Normalise et vérifie l'adresse du serveur : HTTPS obligatoire. */
export const SCHEME_PREFIX = 'https://';

/** Keeps the field's "https://" prefix and collapses a pasted URL ("https://https://x" → "https://x"). */
export function tidyServerInput(input: string): string {
  const value = input.replace(/^\s+/, '');
  if (!value) return SCHEME_PREFIX;
  return value.replace(/^(?:[a-z]+:\/\/)+(?=[a-z]+:\/\/)/i, '');
}

export function normalizeServerUrl(input: string): string {
  let url = input.trim();
  if (!url || /^[a-z]+:\/\/$/i.test(url)) throw new Error(t('error.serverMissing'));
  if (!/^[a-z]+:\/\//i.test(url)) url = `https://${url}`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(t('error.serverInvalid'));
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(t('error.httpsOnly'));
  }
  if (parsed.username || parsed.password) {
    throw new Error("L'adresse ne doit pas contenir d'identifiants");
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}

async function request<T>(url: string, init: RequestInit & { auth: string; timeoutMs?: number }): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 20000);
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: init.auth,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch (e) {
    throw new ApiError((e as Error).name === 'AbortError' ? t('error.serverTimeout') : t('error.serverUnreachable'), 0);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    if (res.status === 401) throw new ApiError(t('error.unauthorized'), 401);
    throw new ApiError(t('error.server', { status: res.status }), res.status);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function getPublicInfo(serverUrl: string) {
  return request<{ ServerName: string; Version: string; Id: string }>(`${serverUrl}/System/Info/Public`, {
    method: 'GET',
    auth: buildAuthHeader('probe'),
  });
}

export async function authenticate(
  serverUrl: string,
  username: string,
  password: string,
  deviceId: string,
): Promise<{ token: string; userId: string; userName: string }> {
  const data = await request<Raw>(`${serverUrl}/Users/AuthenticateByName`, {
    method: 'POST',
    auth: buildAuthHeader(deviceId),
    body: JSON.stringify({ Username: username, Pw: password }),
  });
  return { token: data.AccessToken, userId: data.User.Id, userName: data.User.Name };
}

/* ------------------------------------------------------------ Quick Connect
 * Connexion sans mot de passe : Pulse affiche un code, l'utilisateur l'autorise depuis un appareil
 * déjà connecté (Jellyfin › Profil › Quick Connect). Le secret reste lié à l'identifiant d'appareil. */

export async function quickConnectEnabled(serverUrl: string, deviceId: string): Promise<boolean> {
  try {
    return (
      (await request<boolean>(`${serverUrl}/QuickConnect/Enabled`, {
        method: 'GET',
        auth: buildAuthHeader(deviceId),
      })) === true
    );
  } catch {
    return false;
  }
}

export async function quickConnectInitiate(serverUrl: string, deviceId: string) {
  const r = await request<Raw>(`${serverUrl}/QuickConnect/Initiate`, {
    method: 'POST',
    auth: buildAuthHeader(deviceId),
  });
  if (typeof r?.Secret !== 'string' || typeof r?.Code !== 'string') throw new Error(t('quick.unavailable'));
  return { secret: r.Secret as string, code: r.Code as string };
}

export async function quickConnectAuthorized(serverUrl: string, deviceId: string, secret: string): Promise<boolean> {
  const u = new URL(`${serverUrl}/QuickConnect/Connect`);
  u.searchParams.set('secret', secret);
  const r = await request<Raw>(u.toString(), { method: 'GET', auth: buildAuthHeader(deviceId) });
  return r?.Authenticated === true;
}

export async function authenticateQuickConnect(
  serverUrl: string,
  secret: string,
  deviceId: string,
): Promise<{ token: string; userId: string; userName: string }> {
  const data = await request<Raw>(`${serverUrl}/Users/AuthenticateWithQuickConnect`, {
    method: 'POST',
    auth: buildAuthHeader(deviceId),
    body: JSON.stringify({ Secret: secret }),
  });
  return { token: data.AccessToken, userId: data.User.Id, userName: data.User.Name };
}

const TRACK_FIELDS = 'ParentId,Genres,DateCreated,MediaStreams';
const ALBUM_FIELDS = 'ChildCount,Genres,DateCreated,ProductionYear';

function ticksToMs(ticks?: number) {
  return ticks ? Math.round(ticks / 10000) : 0;
}

export function mapTrack(i: Raw): Track {
  const hasOwnImage = !!i.ImageTags?.Primary;
  return {
    id: i.Id,
    title: i.Name ?? t('common.untitled'),
    artist: (i.Artists && i.Artists.length ? i.Artists.join(', ') : i.AlbumArtist) ?? t('common.unknownArtist'),
    artistId: i.ArtistItems?.[0]?.Id ?? i.AlbumArtists?.[0]?.Id,
    albumArtist: i.AlbumArtist,
    album: i.Album ?? '',
    albumId: i.AlbumId,
    durationMs: ticksToMs(i.RunTimeTicks),
    imageId: hasOwnImage ? i.Id : i.AlbumId,
    imageTag: hasOwnImage ? i.ImageTags.Primary : i.AlbumPrimaryImageTag,
    trackNumber: i.IndexNumber,
    discNumber: i.ParentIndexNumber,
    isFavorite: !!i.UserData?.IsFavorite,
    disliked: i.UserData?.Likes === false,
    genres: Array.isArray(i.Genres)
      ? (i.Genres as unknown[]).filter((g): g is string => typeof g === 'string')
      : undefined,
    playCount: i.UserData?.PlayCount,
    year: i.ProductionYear,
    gainDb: typeof i.NormalizationGain === 'number' ? i.NormalizationGain : undefined,
    codec: (i.MediaStreams as Raw[] | undefined)?.find((m) => m.Type === 'Audio')?.Codec?.toLowerCase(),
    container: typeof i.Container === 'string' ? i.Container.toLowerCase() : undefined,
    bitrate: (i.MediaStreams as Raw[] | undefined)?.find((m) => m.Type === 'Audio')?.BitRate,
    playlistItemId: typeof i.PlaylistItemId === 'string' ? i.PlaylistItemId : undefined,
  };
}

export function mapAlbum(i: Raw): Album {
  return {
    id: i.Id,
    name: i.Name ?? t('common.untitled'),
    artist: i.AlbumArtist ?? i.AlbumArtists?.[0]?.Name ?? t('common.unknownArtist'),
    artistId: i.AlbumArtists?.[0]?.Id,
    year: i.ProductionYear,
    imageTag: i.ImageTags?.Primary,
    isFavorite: !!i.UserData?.IsFavorite,
    trackCount: i.ChildCount ?? i.SongCount,
    durationMs: ticksToMs(i.RunTimeTicks),
    genres: i.Genres,
  };
}

/** Artiste resté dans la base sans aucun album ni titre (albums supprimés, tag orphelin) : on ne l'affiche pas. */
const hasContent = (i: Raw) => !(i.SongCount === 0 && i.AlbumCount === 0);

export function mapArtist(i: Raw): Artist {
  return {
    id: i.Id,
    name: i.Name ?? t('common.unknownArtist'),
    imageTag: i.ImageTags?.Primary,
    backdropTag: i.BackdropImageTags?.[0],
    isFavorite: !!i.UserData?.IsFavorite,
    albumCount: i.AlbumCount,
    overview: i.Overview,
  };
}

export function mapPlaylist(i: Raw): Playlist {
  return {
    id: i.Id,
    name: i.Name ?? 'Playlist',
    imageTag: i.ImageTags?.Primary,
    trackCount: i.ChildCount,
    durationMs: ticksToMs(i.RunTimeTicks),
  };
}

const SORTS: Record<AlbumSort, [string, string]> = {
  recent: ['DateCreated,SortName', 'Descending'],
  name: ['SortName', 'Ascending'],
  artist: ['AlbumArtist,ProductionYear,SortName', 'Ascending'],
  year: ['ProductionYear,SortName', 'Descending'],
  random: ['Random', 'Ascending'],
  released: ['PremiereDate,ProductionYear,SortName', 'Descending'],
};

export type Quality = 'original' | '320' | '192' | '128';

/** Conteneurs lus nativement par ExoPlayer ; le reste est transcodé en MP3. */
const DIRECT_CONTAINERS = 'flac,mp3,aac,m4a|aac,m4b|aac,ogg|vorbis,ogg|opus,opus,webm|opus,webma,wav';

export class JellyfinClient {
  readonly auth: string;

  constructor(readonly session: Session) {
    this.auth = buildAuthHeader(session.deviceId, session.token);
  }

  private url(path: string, params?: Record<string, string | number | boolean | undefined>) {
    const u = new URL(this.session.serverUrl + path);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
      }
    }
    return u.toString();
  }

  get<T = Raw>(path: string, params?: Record<string, string | number | boolean | undefined>) {
    return request<T>(this.url(path, params), { method: 'GET', auth: this.auth });
  }

  post<T = Raw>(path: string, body?: unknown, params?: Record<string, string | number | boolean | undefined>) {
    return request<T>(this.url(path, params), {
      method: 'POST',
      auth: this.auth,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  del<T = Raw>(path: string, params?: Record<string, string | number | boolean | undefined>) {
    return request<T>(this.url(path, params), { method: 'DELETE', auth: this.auth });
  }

  /* ------------------------------------------------------------ images & flux */

  imageUrl(id: string | undefined, tag?: string, size = 300) {
    if (!id) return undefined;
    return this.url(p`/Items/${id}/Images/Primary`, {
      fillWidth: size,
      fillHeight: size,
      quality: 90,
      tag,
    });
  }

  backdropUrl(id: string, tag?: string, width = 900) {
    return this.url(p`/Items/${id}/Images/Backdrop/0`, { fillWidth: width, quality: 85, tag });
  }

  /** Le téléphone sait-il lire ce fichier tel quel ? (sinon : transcodage HLS) */
  private canDirectPlay(t: Pick<Track, 'codec' | 'container'>) {
    const codec = t.codec;
    if (codec) {
      return ['mp3', 'flac', 'aac', 'vorbis', 'opus'].includes(codec) || codec.startsWith('pcm_');
    }
    const c = t.container;
    if (!c) return true;
    return ['mp3', 'flac', 'ogg', 'oga', 'opus', 'wav', 'webm', 'webma', 'aac', 'm4a'].some((x) =>
      c.split(',').includes(x),
    );
  }

  private webUniversal(trackId: string, quality: Quality) {
    const bitrate = quality === 'original' ? 999_999_999 : Number(quality) * 1000;
    return this.url(p`/Audio/${trackId}/universal`, {
      UserId: this.session.userId,
      DeviceId: this.session.deviceId,
      MaxStreamingBitrate: bitrate,
      Container: quality === 'original' ? DIRECT_CONTAINERS : 'mp3',
      TranscodingContainer: 'mp3',
      TranscodingProtocol: 'http',
      AudioCodec: 'mp3',
      // Le jeton est dans l'adresse (balise <audio>) : jamais de redirection vers un autre hôte.
      EnableRedirection: false,
      EnableRemoteMedia: false,
      // « ApiKey » (Jellyfin 10.10+, seul accepté quand l'administrateur coupe les anciennes méthodes)
      // et « api_key » pour les serveurs plus anciens ; si les deux sont lus, ApiKey l'emporte.
      ApiKey: this.session.token,
      api_key: this.session.token,
    });
  }

  /**
   * Extrait d'écoute (feuille d'ajout de titres) : MP3 léger qui commence à `startMs`, lu par une balise <audio>.
   * Même compromis que la lecture sous Windows : le jeton est dans l'adresse, vers le seul serveur configuré.
   */
  previewUrl(trackId: string, startMs: number) {
    return this.url(p`/Audio/${trackId}/universal`, {
      UserId: this.session.userId,
      DeviceId: this.session.deviceId,
      MaxStreamingBitrate: 128_000,
      Container: 'mp3',
      TranscodingContainer: 'mp3',
      TranscodingProtocol: 'http',
      AudioCodec: 'mp3',
      StartTimeTicks: Math.max(0, Math.round(startMs)) * 10_000,
      EnableRedirection: false,
      EnableRemoteMedia: false,
      ApiKey: this.session.token,
      api_key: this.session.token,
    });
  }

  private staticUrl(trackId: string) {
    return this.url(p`/Audio/${trackId}/stream`, {
      static: true,
      MediaSourceId: trackId,
      DeviceId: this.session.deviceId,
    });
  }

  /**
   * Source de lecture :
   * - qualité originale + format lisible : fichier d'origine (lecture directe, avance rapide instantanée) ;
   * - sinon : transcodage AAC en HLS, découpé en segments, donc durée connue et avance rapide possible.
   * Dans le navigateur (développement), simple flux MP3 avec le jeton dans l'URL.
   */
  playbackSource(
    t: Pick<Track, 'id' | 'codec' | 'container'>,
    quality: Quality,
  ): { url: string; mimeType?: string; playSessionId?: string } {
    if (!Capacitor.isNativePlatform()) return { url: this.webUniversal(t.id, quality) };
    if (quality === 'original' && this.canDirectPlay(t)) return { url: this.staticUrl(t.id) };
    const bitrate = (quality === 'original' ? 320 : Number(quality)) * 1000;
    const playSession = Math.random().toString(36).slice(2);
    return {
      url: this.url(p`/Audio/${t.id}/main.m3u8`, {
        MediaSourceId: t.id,
        DeviceId: this.session.deviceId,
        PlaySessionId: playSession,
        AudioCodec: 'aac',
        AudioBitRate: bitrate,
        MaxStreamingBitrate: bitrate,
        TranscodingMaxAudioChannels: 2,
        SegmentContainer: 'mp4',
        BreakOnNonKeyFrames: true,
      }),
      mimeType: 'application/x-mpegURL',
      playSessionId: playSession,
    };
  }

  /** Paroles du titre (null s'il n'y en a pas). Nécessite Jellyfin 10.9+. */
  async lyrics(trackId: string): Promise<Lyrics | null> {
    try {
      return parseLyrics(await this.get(p`/Audio/${trackId}/Lyrics`));
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return null;
      throw e;
    }
  }

  /** Fichier à télécharger : l'original si possible, sinon un MP3 complet (lisible hors ligne avec avance rapide). */
  downloadUrl(t: Pick<Track, 'id' | 'codec' | 'container'>, quality: Quality) {
    if (!Capacitor.isNativePlatform()) return this.webUniversal(t.id, quality);
    if (quality === 'original' && this.canDirectPlay(t)) return this.staticUrl(t.id);
    const bitrate = (quality === 'original' ? 320 : Number(quality)) * 1000;
    return this.url(p`/Audio/${t.id}/universal`, {
      UserId: this.session.userId,
      DeviceId: this.session.deviceId,
      MaxStreamingBitrate: bitrate,
      Container: 'mp3',
      TranscodingContainer: 'mp3',
      TranscodingProtocol: 'http',
      AudioCodec: 'mp3',
      // Pas de redirection : l'en-tête d'authentification ne doit jamais suivre vers un autre hôte.
      EnableRedirection: false,
      EnableRemoteMedia: false,
    });
  }

  /* ------------------------------------------------------------ session */

  async validate() {
    return this.get(p`/Users/${this.session.userId}`);
  }

  async logout() {
    try {
      await this.post('/Sessions/Logout');
    } catch {
      /* le jeton est de toute façon supprimé localement */
    }
  }

  /* ------------------------------------------------------------ requêtes */

  private items(params: Record<string, string | number | boolean | undefined>) {
    return this.get<{ Items: Raw[]; TotalRecordCount: number }>('/Items', {
      userId: this.session.userId,
      Recursive: true,
      EnableImageTypes: 'Primary,Backdrop',
      ImageTypeLimit: 1,
      ...params,
    });
  }

  async albums(
    opts: { sort?: AlbumSort; start?: number; limit?: number; favorites?: boolean; artistId?: string } = {},
  ) {
    const [sortBy, sortOrder] = SORTS[opts.sort ?? 'recent'];
    const r = await this.items({
      IncludeItemTypes: 'MusicAlbum',
      SortBy: sortBy,
      SortOrder: sortOrder,
      StartIndex: opts.start ?? 0,
      Limit: opts.limit ?? 60,
      Fields: ALBUM_FIELDS,
      Filters: opts.favorites ? 'IsFavorite' : undefined,
      AlbumArtistIds: opts.artistId,
    });
    return { items: r.Items.map(mapAlbum), total: r.TotalRecordCount };
  }

  async album(id: string) {
    const [info, tracks] = await Promise.all([
      this.get(p`/Items/${id}`, { userId: this.session.userId }).catch(() =>
        this.get(p`/Users/${this.session.userId}/Items/${id}`),
      ),
      this.items({
        ParentId: id,
        IncludeItemTypes: 'Audio',
        SortBy: 'ParentIndexNumber,IndexNumber,SortName',
        SortOrder: 'Ascending',
        Fields: TRACK_FIELDS,
      }),
    ]);
    return { album: mapAlbum(info), tracks: tracks.Items.map(mapTrack) };
  }

  async artists(opts: { start?: number; limit?: number; search?: string } = {}) {
    const r = await this.get<{ Items: Raw[]; TotalRecordCount: number }>('/Artists/AlbumArtists', {
      userId: this.session.userId,
      SortBy: 'SortName',
      SortOrder: 'Ascending',
      StartIndex: opts.start ?? 0,
      Limit: opts.limit ?? 80,
      searchTerm: opts.search,
      Fields: 'ChildCount,ItemCounts',
      EnableImageTypes: 'Primary,Backdrop',
      ImageTypeLimit: 1,
    });
    return { items: r.Items.filter(hasContent).map(mapArtist), total: r.TotalRecordCount };
  }

  async artist(id: string) {
    const [info, albums, top] = await Promise.all([
      this.get(p`/Items/${id}`, { userId: this.session.userId }).catch(() =>
        this.get(p`/Users/${this.session.userId}/Items/${id}`),
      ),
      this.albums({ artistId: id, sort: 'year', limit: 200 }),
      this.items({
        ArtistIds: id,
        IncludeItemTypes: 'Audio',
        SortBy: 'PlayCount,SortName',
        SortOrder: 'Descending',
        Limit: 10,
        Fields: TRACK_FIELDS,
      }),
    ]);
    return { artist: mapArtist(info), albums: albums.items, topTracks: top.Items.map(mapTrack) };
  }

  async artistTracks(id: string, shuffle = false) {
    const r = await this.items({
      ArtistIds: id,
      IncludeItemTypes: 'Audio',
      SortBy: shuffle ? 'Random' : 'ProductionYear,Album,ParentIndexNumber,IndexNumber',
      SortOrder: 'Ascending',
      Limit: 500,
      Fields: TRACK_FIELDS,
    });
    return r.Items.map(mapTrack);
  }

  async playlists() {
    const r = await this.items({
      IncludeItemTypes: 'Playlist',
      SortBy: 'SortName',
      SortOrder: 'Ascending',
      Fields: 'ChildCount',
      MediaTypes: 'Audio',
    });
    return r.Items.map(mapPlaylist);
  }

  async playlist(id: string) {
    const [info, tracks] = await Promise.all([
      this.get(p`/Items/${id}`, { userId: this.session.userId }).catch(() =>
        this.get(p`/Users/${this.session.userId}/Items/${id}`),
      ),
      this.get<{ Items: Raw[] }>(p`/Playlists/${id}/Items`, {
        userId: this.session.userId,
        Fields: TRACK_FIELDS,
        EnableImageTypes: 'Primary',
        ImageTypeLimit: 1,
      }),
    ]);
    return {
      playlist: mapPlaylist(info),
      tracks: tracks.Items.filter((i) => i.Type === 'Audio').map(mapTrack),
    };
  }

  async tracks(opts: {
    sort?: string;
    order?: 'Ascending' | 'Descending';
    limit?: number;
    start?: number;
    favorites?: boolean;
    played?: boolean;
    disliked?: boolean;
    /** Réponse allégée (genres, album, écoutes) : pour le profil de goûts, pas pour la lecture. */
    lite?: boolean;
  }) {
    const r = await this.items({
      IncludeItemTypes: 'Audio',
      SortBy: opts.sort ?? 'SortName',
      SortOrder: opts.order ?? 'Ascending',
      Limit: opts.limit ?? 100,
      StartIndex: opts.start ?? 0,
      Fields: opts.lite ? 'Genres' : TRACK_FIELDS,
      ...(opts.lite ? { EnableImages: false } : {}),
      Filters:
        [opts.favorites ? 'IsFavorite' : '', opts.played ? 'IsPlayed' : '', opts.disliked ? 'Dislikes' : '']
          .filter(Boolean)
          .join(',') || undefined,
    });
    return { items: r.Items.map(mapTrack), total: r.TotalRecordCount };
  }

  async recentlyPlayedAlbums(limit = 12): Promise<Album[]> {
    const r = await this.tracks({ sort: 'DatePlayed', order: 'Descending', limit: 80, played: true });
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const tr of r.items) {
      if (tr.albumId && !seen.has(tr.albumId)) {
        seen.add(tr.albumId);
        ids.push(tr.albumId);
      }
      if (ids.length >= limit) break;
    }
    if (!ids.length) return [];
    const albums = await this.items({ Ids: ids.join(','), IncludeItemTypes: 'MusicAlbum', Fields: ALBUM_FIELDS });
    const byId = new Map(albums.Items.map((a) => [a.Id as string, mapAlbum(a)]));
    return ids.map((id) => byId.get(id)).filter((a): a is Album => !!a);
  }

  async search(term: string) {
    const [tracks, albums, artistRes] = await Promise.all([
      this.items({ searchTerm: term, IncludeItemTypes: 'Audio', Limit: 30, Fields: TRACK_FIELDS }),
      this.items({ searchTerm: term, IncludeItemTypes: 'MusicAlbum', Limit: 20, Fields: ALBUM_FIELDS }),
      // Tous les artistes (pas seulement ceux d'albums) : les invités (« Kik, Rubi ») comptent aussi.
      this.get<{ Items: Raw[] }>('/Artists', {
        userId: this.session.userId,
        searchTerm: term,
        Limit: 15,
        Fields: 'ItemCounts',
        EnableImageTypes: 'Primary,Backdrop',
        ImageTypeLimit: 1,
      }),
    ]);
    const artists = artistRes.Items.filter(hasContent).map(mapArtist);
    // Le serveur ne cherche que dans les noms : pour « KIK », on ajoute les albums et titres des artistes
    // dont le nom commence par la recherche, après les résultats trouvés par nom.
    const q = term.trim().toLowerCase();
    const ids = artists
      .filter((a) => a.name.toLowerCase().startsWith(q))
      .slice(0, 3)
      .map((a) => a.id);
    const [byAlbums, byTracks] = ids.length
      ? await Promise.all([
          this.items({
            IncludeItemTypes: 'MusicAlbum',
            AlbumArtistIds: ids.join(','),
            SortBy: 'ProductionYear,SortName',
            SortOrder: 'Descending',
            Limit: 20,
            Fields: ALBUM_FIELDS,
          }),
          this.items({
            IncludeItemTypes: 'Audio',
            ArtistIds: ids.join(','),
            SortBy: 'PlayCount,SortName',
            SortOrder: 'Descending',
            Limit: 30,
            Fields: TRACK_FIELDS,
          }),
        ]).catch(() => [{ Items: [] }, { Items: [] }])
      : [{ Items: [] }, { Items: [] }];
    const uniq = <T extends { Id?: string }>(list: T[]) => {
      const seen = new Set<string>();
      return list.filter((i) => !!i.Id && !seen.has(i.Id) && !!seen.add(i.Id));
    };
    return {
      tracks: uniq([...tracks.Items, ...byTracks.Items])
        .slice(0, 40)
        .map(mapTrack),
      albums: uniq([...albums.Items, ...byAlbums.Items])
        .slice(0, 30)
        .map(mapAlbum),
      artists,
    };
  }

  /** Mix automatique Jellyfin à partir d'un titre (équivalent « radio »). */
  /** Titres par identifiant (les identifiants inconnus du serveur sont simplement absents). */
  async tracksByIds(ids: string[]): Promise<Track[]> {
    if (!ids.length) return [];
    const r = await this.items({ Ids: ids.join(','), IncludeItemTypes: 'Audio', Fields: TRACK_FIELDS });
    return r.Items.map(mapTrack);
  }

  async instantMix(itemId: string, limit = 50) {
    const r = await this.get<{ Items: Raw[] }>(p`/Items/${itemId}/InstantMix`, {
      userId: this.session.userId,
      Limit: limit,
      Fields: TRACK_FIELDS,
      EnableImageTypes: 'Primary',
      ImageTypeLimit: 1,
    });
    return r.Items.filter((i) => i.Type === 'Audio').map(mapTrack);
  }

  async randomTracks(limit = 100) {
    return (await this.tracks({ sort: 'Random', limit })).items;
  }

  /* ------------------------------------------------------------ profil */

  userImageUrl(size = 96) {
    return this.url(p`/Users/${this.session.userId}/Images/Primary`, {
      fillWidth: size,
      fillHeight: size,
      quality: 90,
    });
  }

  /* ------------------------------------------------------------ accueil */

  /** Artistes les plus écoutés, déduits de l'historique de lecture. */
  async topArtists(limit = 10): Promise<Artist[]> {
    const r = await this.tracks({ sort: 'PlayCount', order: 'Descending', limit: 300, played: true });
    const score = new Map<string, number>();
    for (const tr of r.items) {
      if (!tr.artistId) continue;
      score.set(tr.artistId, (score.get(tr.artistId) ?? 0) + Math.max(1, tr.playCount ?? 1));
    }
    const ids = [...score.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([id]) => id);
    if (!ids.length) return [];
    const res = await this.get<{ Items: Raw[] }>('/Items', {
      userId: this.session.userId,
      Ids: ids.join(','),
      EnableImageTypes: 'Primary',
      ImageTypeLimit: 1,
    });
    const byId = new Map(res.Items.map((a) => [a.Id as string, mapArtist(a)]));
    return ids.map((id) => byId.get(id)).filter((a): a is Artist => !!a);
  }

  async favoriteArtists(): Promise<Artist[]> {
    const r = await this.get<{ Items: Raw[] }>('/Artists/AlbumArtists', {
      userId: this.session.userId,
      IsFavorite: true,
      SortBy: 'SortName',
      Fields: 'ItemCounts',
      EnableImageTypes: 'Primary',
      ImageTypeLimit: 1,
    });
    return r.Items.filter(hasContent)
      .map(mapArtist)
      .filter((a) => a.isFavorite !== false);
  }

  /* ------------------------------------------------------------ genres */

  async genres(limit = 60): Promise<Genre[]> {
    const r = await this.get<{ Items: Raw[] }>('/MusicGenres', {
      userId: this.session.userId,
      SortBy: 'SortName',
      Limit: 300,
      Fields: 'ItemCounts',
    });
    // La page d'un genre montre ses albums : un genre sans album (tag orphelin) serait une page vide.
    const filled = r.Items.filter((g) => g.AlbumCount !== 0);
    return cleanGenres(filled.map((g) => ({ id: g.Id, name: g.Name ?? '' }))).slice(0, limit);
  }

  async albumsByGenre(genreId: string, opts: { limit?: number; random?: boolean } = {}) {
    const r = await this.items({
      IncludeItemTypes: 'MusicAlbum',
      GenreIds: genreId,
      SortBy: opts.random ? 'Random' : 'SortName',
      SortOrder: 'Ascending',
      Limit: opts.limit ?? 200,
      Fields: ALBUM_FIELDS,
    });
    return r.Items.map(mapAlbum);
  }

  /* ------------------------------------------------------------ playlists */

  async createPlaylist(name: string, trackIds: string[] = []) {
    const r = await this.post<{ Id: string }>('/Playlists', {
      Name: name,
      Ids: trackIds,
      UserId: this.session.userId,
      MediaType: 'Audio',
      // Sans ça, Jellyfin crée la playlist publique : visible par tous les comptes du serveur.
      IsPublic: false,
    });
    return r.Id;
  }

  /** Quick Connect activé sur le serveur (pour autoriser un autre appareil depuis Pulse). */
  async quickConnectAvailable(): Promise<boolean> {
    return (await this.get<boolean>('/QuickConnect/Enabled').catch(() => false)) === true;
  }

  /**
   * Autorise l'appareil qui affiche ce code Quick Connect : il obtient une session sur ce compte.
   * Code à 6 chiffres uniquement ; à n'appeler qu'après une saisie et une validation explicites.
   */
  async authorizeQuickConnect(code: string): Promise<boolean> {
    if (!/^\d{6}$/.test(code)) return false;
    return (
      (await this.post<boolean>('/QuickConnect/Authorize', undefined, { code, userId: this.session.userId })) === true
    );
  }

  /**
   * Droits sur une playlist : modifiable si on en est le propriétaire ou si elle nous est partagée en écriture
   * (Jellyfin 10.9+). Publique = visible par tous les comptes du serveur.
   */
  async playlistAccess(id: string): Promise<{ canEdit: boolean; isPublic: boolean }> {
    const [me, info] = await Promise.all([
      this.get<{ CanEdit?: boolean }>(p`/Playlists/${id}/Users/${this.session.userId}`).catch(() => null),
      this.get<{ OpenAccess?: boolean }>(p`/Playlists/${id}`).catch(() => null),
    ]);
    return { canEdit: me?.CanEdit === true, isPublic: info?.OpenAccess === true };
  }

  async updatePlaylist(id: string, changes: { name?: string; isPublic?: boolean }) {
    await this.post(p`/Playlists/${id}`, {
      ...(changes.name !== undefined ? { Name: changes.name } : {}),
      ...(changes.isPublic !== undefined ? { IsPublic: changes.isPublic } : {}),
    });
  }

  async removeFromPlaylist(id: string, entryIds: string[]) {
    if (!entryIds.length) return;
    await this.del(p`/Playlists/${id}/Items`, { entryIds: entryIds.join(',') });
  }

  async movePlaylistItem(id: string, entryId: string, index: number) {
    await this.post(p`/Playlists/${id}/Items/${entryId}/Move/${String(index)}`);
  }

  /** Supprime la playlist (le serveur n'accepte que pour son propriétaire ou un administrateur). */
  async deletePlaylist(id: string) {
    await this.del(p`/Items/${id}`);
  }

  async addToPlaylist(playlistId: string, trackIds: string[]) {
    await this.post(p`/Playlists/${playlistId}/Items`, undefined, {
      ids: trackIds.join(','),
      userId: this.session.userId,
    });
  }

  /**
   * « Je n'aime pas » (true) ou retrait de la note (false), enregistré sur le serveur pour ce compte :
   * identique sur tous les appareils. Jellyfin 10.9+ (`/UserItems`), repli sur l'ancienne adresse.
   */
  async setDislike(itemId: string, dislike: boolean) {
    const path = p`/UserItems/${itemId}/Rating`;
    const legacy = p`/Users/${this.session.userId}/Items/${itemId}/Rating`;
    try {
      if (dislike) await this.post(path, undefined, { userId: this.session.userId, likes: false });
      else await this.del(path, { userId: this.session.userId });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        if (dislike) await this.post(legacy, undefined, { likes: false });
        else await this.del(legacy);
      } else {
        throw e;
      }
    }
  }

  async setFavorite(itemId: string, favorite: boolean) {
    const path = p`/UserFavoriteItems/${itemId}`;
    const legacy = p`/Users/${this.session.userId}/FavoriteItems/${itemId}`;
    try {
      if (favorite) await this.post(path, undefined, { userId: this.session.userId });
      else await this.del(path, { userId: this.session.userId });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        if (favorite) await this.post(legacy);
        else await this.del(legacy);
      } else {
        throw e;
      }
    }
  }
}

/** Clé de regroupement : « Hip-Hop », « hip hop » et « HIP HOP » sont le même genre. */
export function genreKey(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[-_/.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Genres présentables : sans étiquettes parasites (« 0 », « - », vides) et sans doublons de casse ou de ponctuation.
 * Les variantes regroupées partagent une seule tuile ; leurs identifiants sont réunis (GenreIds accepte une liste).
 */
export function cleanGenres(list: { id: string; name: string }[]): { id: string; name: string }[] {
  const groups = new Map<string, { ids: string[]; names: string[] }>();
  for (const g of list) {
    const name = g.name.trim();
    const key = genreKey(name);
    if (key.length < 2 || !/[a-z\u00C0-\uFFFF]/i.test(key)) continue;
    const grp = groups.get(key) ?? { ids: [], names: [] };
    if (!grp.ids.includes(g.id)) grp.ids.push(g.id);
    grp.names.push(name);
    groups.set(key, grp);
  }
  return [...groups.values()].map((grp) => ({
    id: grp.ids.join(','),
    // Le nom le mieux écrit : avec majuscule de préférence.
    name: grp.names.find((n) => /^[A-Z\u00C0-\u00DE]/.test(n)) ?? grp.names[0],
  }));
}
