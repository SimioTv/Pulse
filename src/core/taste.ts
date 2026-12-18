import type { Track } from './jellyfin/types';
import { genreKey } from './jellyfin/client';

/**
 * Profil de goûts, calculé sur le téléphone à partir de ce que le serveur sait déjà
 * (titres aimés, titres « je n'aime pas », nombre d'écoutes) :
 *  - un titre aimé fait monter son album et ses genres ;
 *  - un titre « je n'aime pas » n'est plus jamais proposé, et fait un peu descendre son album
 *    et ses genres ; jamais l'artiste entier ;
 *  - un titre exclu de mes goûts ne compte pas du tout.
 */
export interface Taste {
  genres: Map<string, number>;
  albums: Map<string, number>;
  /** Artistes des titres aimés ou très écoutés (jamais négatif : un « je n'aime pas » ne vise pas l'artiste). */
  artists: Map<string, number>;
  disliked: Set<string>;
}

const artistKey = (tr: Track) => (tr.artistId ?? tr.artist ?? '').toLowerCase() || undefined;

export interface TasteInput {
  liked: Track[];
  disliked: Track[];
  played: Track[];
  excluded: Set<string>;
}

const LIKE = 3;
const DISLIKE_GENRE = -2;
const DISLIKE_ALBUM = -4;

function add(map: Map<string, number>, key: string | undefined, v: number) {
  if (!key) return;
  map.set(key, (map.get(key) ?? 0) + v);
}

export function buildTaste({ liked, disliked, played, excluded }: TasteInput): Taste {
  const genres = new Map<string, number>();
  const albums = new Map<string, number>();
  const artists = new Map<string, number>();
  const dislikedIds = new Set<string>();
  for (const tr of played) {
    if (excluded.has(tr.id)) continue;
    // Les écoutes répétées comptent, mais moins que des goûts exprimés (logarithme).
    const w = Math.log2(1 + (tr.playCount ?? 0));
    for (const g of tr.genres ?? []) add(genres, genreKey(g), w / 2);
    add(albums, tr.albumId, w / 2);
    add(artists, artistKey(tr), w / 4);
  }
  for (const tr of liked) {
    if (excluded.has(tr.id)) continue;
    for (const g of tr.genres ?? []) add(genres, genreKey(g), LIKE);
    add(albums, tr.albumId, LIKE);
    add(artists, artistKey(tr), LIKE / 2);
  }
  for (const tr of disliked) {
    dislikedIds.add(tr.id);
    if (excluded.has(tr.id)) continue;
    for (const g of tr.genres ?? []) add(genres, genreKey(g), DISLIKE_GENRE);
    add(albums, tr.albumId, DISLIKE_ALBUM);
  }
  return { genres, albums, artists, disliked: dislikedIds };
}

/** Note d'un titre : moyenne des genres + album. −∞ pour un titre « je n'aime pas ». */
export function scoreTrack(taste: Taste, tr: Track, isDisliked?: (tr: Track) => boolean): number {
  // `isDisliked` tient compte des changements faits sur le téléphone depuis le dernier chargement.
  if (isDisliked ? isDisliked(tr) : taste.disliked.has(tr.id) || tr.disliked) return -Infinity;
  const gs = (tr.genres ?? []).map((g) => taste.genres.get(genreKey(g)) ?? 0);
  const genre = gs.length ? gs.reduce((a, b) => a + b, 0) / gs.length : 0;
  const artist = taste.artists?.get(artistKey(tr) ?? '') ?? 0;
  return genre + (tr.albumId ? (taste.albums.get(tr.albumId) ?? 0) : 0) + artist / 2;
}

/**
 * Ce qui a été lancé volontairement (album, playlist, titre) : sert de repère à la lecture continue,
 * surtout quand l'historique est mince.
 */
export interface SessionContext {
  /** Part de chaque genre dans ce qui a été lancé (0 à 1). */
  genres: Map<string, number>;
  artists: Set<string>;
}

export function sessionContext(tracks: Track[]): SessionContext {
  const genres = new Map<string, number>();
  const artists = new Set<string>();
  for (const tr of tracks) {
    for (const g of tr.genres ?? []) add(genres, genreKey(g), 1 / Math.max(1, tracks.length));
    const a = artistKey(tr);
    if (a) artists.add(a);
  }
  return { genres, artists };
}

/** Ressemblance avec ce qui a été lancé : genres partagés, puis même artiste. */
export function contextScore(ctx: SessionContext, tr: Track): number {
  const gs = (tr.genres ?? []).map((g) => ctx.genres.get(genreKey(g)) ?? 0);
  const genre = gs.length ? gs.reduce((a, b) => a + b, 0) / gs.length : 0;
  return genre * 4 + (ctx.artists.has(artistKey(tr) ?? '') ? 1.5 : 0);
}

/**
 * Classe des suggestions : retire les titres « je n'aime pas », met en avant ce qui ressemble à ce qui est aimé,
 * garde une part de hasard (pour découvrir) et de variété (pas plus de `perAlbum` titres d'un même album à la suite).
 */
export function rankSuggestions(
  taste: Taste | null,
  tracks: Track[],
  opts: {
    random?: () => number;
    perAlbum?: number;
    jitter?: number;
    isDisliked?: (tr: Track) => boolean;
    /** Repère de la lecture continue (ce qui a été lancé). */
    context?: SessionContext;
  } = {},
): Track[] {
  const random = opts.random ?? Math.random;
  const jitter = opts.jitter ?? 2;
  const perAlbum = opts.perAlbum ?? 2;
  const scored = tracks
    .map((tr) => {
      const dis = opts.isDisliked ? opts.isDisliked(tr) : !!tr.disliked || !!taste?.disliked.has(tr.id);
      const base = taste ? scoreTrack(taste, tr, () => false) : 0;
      return { tr, s: dis ? -Infinity : base + (opts.context ? contextScore(opts.context, tr) : 0) };
    })
    .filter((x) => x.s !== -Infinity)
    .map((x) => ({ tr: x.tr, s: x.s + random() * jitter }))
    .sort((a, b) => b.s - a.s);
  // Variété : un album ne monopolise pas le début de la liste.
  const out: Track[] = [];
  const later: Track[] = [];
  const count = new Map<string, number>();
  for (const { tr } of scored) {
    const key = tr.albumId ?? tr.id;
    const n = count.get(key) ?? 0;
    if (n < perAlbum) {
      out.push(tr);
      count.set(key, n + 1);
    } else later.push(tr);
  }
  return [...out, ...later];
}
