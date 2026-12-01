import type { Quality } from './jellyfin/client';
import type { Track } from './jellyfin/types';

const LOSSLESS = new Set(['flac', 'alac', 'wav', 'pcm', 'aiff', 'ape', 'wv']);
const OVERHEAD = 1.03; // en-têtes, conteneur, pochette intégrée

/** Débit (bit/s) attendu pour un téléchargement dans cette qualité. */
export function expectedBitrate(track: Pick<Track, 'codec' | 'bitrate'>, quality: Quality): number {
  if (quality !== 'original') return Number(quality) * 1000;
  if (track.bitrate && track.bitrate > 0) return track.bitrate;
  return track.codec && LOSSLESS.has(track.codec) ? 1_000_000 : 320_000;
}

/** Taille estimée (octets) d'un titre téléchargé : sert à respecter le quota avant de lancer le téléchargement. */
export function estimateTrackBytes(track: Pick<Track, 'codec' | 'bitrate' | 'durationMs'>, quality: Quality): number {
  const seconds = Math.max(0, track.durationMs) / 1000;
  return Math.ceil(((expectedBitrate(track, quality) * seconds) / 8) * OVERHEAD);
}

export const GB = 1024 * 1024 * 1024;

/**
 * Garde les titres, dans l'ordre, tant qu'ils tiennent dans la place restante.
 * `quotaBytes` = 0 signifie « illimité ».
 */
export function fitInQuota<T>(items: T[], sizeOf: (t: T) => number, committedBytes: number, quotaBytes: number) {
  if (quotaBytes <= 0) return { accepted: items, rejected: [] as T[] };
  let room = quotaBytes - committedBytes;
  const accepted: T[] = [];
  const rejected: T[] = [];
  for (const it of items) {
    // On s'arrête au premier titre qui ne tient pas : un album reste complet dans l'ordre, sans trous.
    const size = sizeOf(it);
    if (!rejected.length && size <= room) {
      accepted.push(it);
      room -= size;
    } else rejected.push(it);
  }
  return { accepted, rejected };
}
