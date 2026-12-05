/**
 * Récap d'une période (mois ou année civile) à partir du journal d'écoute.
 * Les titres exclus de mes goûts n'y figurent pas.
 */

/** [début (ms), identifiant du titre, durée écoutée (ms)] */
export type Listen = [number, string, number];

export interface ListenTrack {
  title: string;
  artist: string;
  artistId?: string;
  album: string;
  albumId?: string;
  imageId?: string;
  imageTag?: string;
  genres?: string[];
}

export interface Ranked<T> {
  item: T;
  plays: number;
}

export interface Recap {
  minutes: number;
  plays: number;
  distinctTracks: number;
  distinctArtists: number;
  topTracks: Ranked<{ id: string } & ListenTrack>[];
  topArtists: Ranked<{ name: string; artistId?: string; imageId?: string; imageTag?: string }>[];
  topAlbums: Ranked<{ id: string; name: string; artist: string; imageId?: string; imageTag?: string }>[];
  topGenres: Ranked<{ name: string }>[];
  /** Jour de la semaine le plus écouté (0 = dimanche), ou null. */
  busiestDay: number | null;
}

function top<T>(map: Map<string, { item: T; plays: number }>, n: number): Ranked<T>[] {
  return [...map.values()].sort((a, b) => b.plays - a.plays).slice(0, n);
}

export function computeRecap(
  listens: Listen[],
  tracks: Record<string, ListenTrack>,
  excluded: Set<string> = new Set(),
  n = 5,
): Recap {
  const byTrack = new Map<string, { item: { id: string } & ListenTrack; plays: number }>();
  const byArtist = new Map<string, Ranked<Recap['topArtists'][number]['item']>>();
  const byAlbum = new Map<string, Ranked<Recap['topAlbums'][number]['item']>>();
  const byGenre = new Map<string, Ranked<{ name: string }>>();
  const days = [0, 0, 0, 0, 0, 0, 0];
  let ms = 0;
  let plays = 0;
  for (const [ts, id, dur] of listens) {
    const tr = tracks[id];
    if (!tr || excluded.has(id)) continue;
    plays++;
    ms += Math.max(0, dur);
    days[new Date(ts).getDay()] += dur;
    const t = byTrack.get(id) ?? { item: { id, ...tr }, plays: 0 };
    t.plays++;
    byTrack.set(id, t);
    // Artiste principal (le premier quand il y en a plusieurs).
    const artist = tr.artist.split(', ')[0];
    const a = byArtist.get(artist) ?? {
      item: { name: artist, artistId: tr.artistId, imageId: tr.artistId, imageTag: undefined },
      plays: 0,
    };
    a.plays++;
    byArtist.set(artist, a);
    if (tr.albumId) {
      const al = byAlbum.get(tr.albumId) ?? {
        item: { id: tr.albumId, name: tr.album, artist, imageId: tr.imageId, imageTag: tr.imageTag },
        plays: 0,
      };
      al.plays++;
      byAlbum.set(tr.albumId, al);
    }
    for (const g of tr.genres ?? []) {
      const key = g.toLowerCase();
      const ge = byGenre.get(key) ?? { item: { name: g }, plays: 0 };
      ge.plays++;
      byGenre.set(key, ge);
    }
  }
  const maxDay = Math.max(...days);
  return {
    minutes: Math.round(ms / 60000),
    plays,
    distinctTracks: byTrack.size,
    distinctArtists: byArtist.size,
    topTracks: top(byTrack, n),
    topArtists: top(byArtist, n),
    topAlbums: top(byAlbum, n),
    topGenres: top(byGenre, n),
    busiestDay: maxDay > 0 ? days.indexOf(maxDay) : null,
  };
}

/** Nombre d'écoutes minimum pour proposer un récap automatiquement. */
export const MIN_PLAYS_FOR_POPUP = 10;

export type RecapPopup = 'month' | 'year' | 'never';

/**
 * Semaine du récap annuel : du 31 décembre au 7 janvier. Renvoie l'année concernée
 * (le 31 décembre : l'année en cours, presque finie ; en janvier : l'année écoulée), sinon null.
 */
export function yearRecapWeek(now: Date): string | null {
  const y = now.getFullYear();
  if (now.getMonth() === 11 && now.getDate() === 31) return String(y);
  if (now.getMonth() === 0 && now.getDate() <= 7) return String(y - 1);
  return null;
}

/**
 * Récap à proposer à l'ouverture, selon le réglage :
 *  - « Chaque année » : celui de l'année, pendant sa semaine (31 décembre – 7 janvier) ;
 *  - « Chaque mois » : celui du mois précédent, et en janvier celui de l'année écoulée (à la place de décembre).
 * Null s'il a déjà été proposé ou si rien n'est à proposer.
 */
export function recapToOffer(now: Date, lastOffered: string | undefined, mode: RecapPopup = 'month'): string | null {
  if (mode === 'never') return null;
  let period: string | null;
  if (mode === 'year') {
    period = yearRecapWeek(now);
  } else {
    const y = now.getFullYear();
    const m = now.getMonth(); // 0 = janvier
    period = m === 0 ? String(y - 1) : `${y}-${String(m).padStart(2, '0')}`;
  }
  return period && period !== lastOffered ? period : null;
}
