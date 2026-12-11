import { useSyncExternalStore } from 'react';
import type { JellyfinClient } from '../core/jellyfin/client';
import type { Track } from '../core/jellyfin/types';
import { vaultGet, vaultSet } from '../platform/vault';
import { recordChange } from './syncLedger';
import { t } from '../i18n';
import { isFavorite, setFavoriteOverride } from './favorites';
import { toast } from './toast';

/**
 * Trois niveaux, inspirés de Spotify :
 *  - « Je n'aime pas » : enregistré sur le serveur Jellyfin (même chose sur tous les appareils) ;
 *    le titre n'est plus jamais proposé (mix, radios, lecture continue, accueil).
 *  - « Masquer dans cet album / cette playlist » : le titre est sauté seulement là (sur ce téléphone).
 *  - « Exclure de mes goûts » : le titre reste écoutable mais ne compte plus dans les suggestions ni le récap.
 * Les deux derniers sont rangés dans le coffre chiffré.
 */

export type Context = { type: 'album' | 'playlist'; id: string };

const HIDDEN = 'hidden';
const EXCLUDED = 'excluded';
const dislikes = new Map<string, boolean>();
const subs = new Set<() => void>();
let version = 0;
function notify() {
  version++;
  subs.forEach((s) => s());
}

function useVersion() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => version,
  );
}

/* ------------------------------------------------------------ je n'aime pas */

export function isDisliked(id: string, fallback?: boolean) {
  return dislikes.has(id) ? dislikes.get(id)! : !!fallback;
}

export function useDisliked(track: Track | null | undefined) {
  useVersion();
  return track ? isDisliked(track.id, track.disliked) : false;
}

/** Bascule « je n'aime pas ». Ne plus aimer un titre retire aussi son cœur, et inversement. */
export async function setDisliked(client: JellyfinClient, track: Track, on: boolean) {
  const wasFav = isFavorite(track.id, track.isFavorite);
  dislikes.set(track.id, on);
  if (on && wasFav) setFavoriteOverride(track.id, false);
  notify();
  try {
    await client.setDislike(track.id, on);
    if (on && wasFav) await client.setFavorite(track.id, false);
    toast(on ? t('dislike.done') : t('dislike.undone'));
  } catch {
    dislikes.set(track.id, !on);
    if (on && wasFav) setFavoriteOverride(track.id, true);
    notify();
    toast(t('error.action'));
  }
}

/** État reçu du serveur en temps réel (« je n'aime pas » posé ou retiré sur un autre appareil). */
export function setDislikedFromServer(id: string, on: boolean) {
  if (dislikes.get(id) === on) return;
  dislikes.set(id, on);
  notify();
}

/** Aimer un titre efface son « je n'aime pas » (appelé par le cœur). */
export function clearDislikeLocally(id: string) {
  if (isDisliked(id)) {
    dislikes.set(id, false);
    notify();
  }
}

/* ------------------------------------------------------------ masqué dans un album / une playlist */

function contextKey(c: Context) {
  return `${c.type}:${c.id}`;
}

function hiddenMap(): Record<string, string[]> {
  const v = vaultGet<Record<string, string[]>>(HIDDEN);
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

export function hiddenIn(c: Context | null | undefined): Set<string> {
  if (!c) return new Set();
  const list = hiddenMap()[contextKey(c)];
  return new Set(Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []);
}

export function useHiddenIn(c: Context | null | undefined) {
  useVersion();
  return hiddenIn(c);
}

export function setHidden(c: Context, trackId: string, on: boolean, quiet = false) {
  const map = { ...hiddenMap() };
  const key = contextKey(c);
  const set = new Set(map[key] ?? []);
  if (on) set.add(trackId);
  else set.delete(trackId);
  if (set.size) map[key] = [...set];
  else delete map[key];
  vaultSet(HIDDEN, map);
  recordChange(`h:${key}:${trackId}`, on ? true : null);
  notify();
  if (!quiet) toast(on ? t(c.type === 'album' ? 'hide.doneAlbum' : 'hide.donePlaylist') : t('hide.undone'));
}

/* ------------------------------------------------------------ exclu de mes goûts */

export function excludedIds(): Set<string> {
  const v = vaultGet<string[]>(EXCLUDED);
  return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
}

export function useExcluded(id: string | undefined) {
  useVersion();
  return id ? excludedIds().has(id) : false;
}

export function setExcluded(id: string, on: boolean, quiet = false) {
  const set = excludedIds();
  if (on) set.add(id);
  else set.delete(id);
  vaultSet(EXCLUDED, [...set]);
  recordChange(`x:${id}`, on ? true : null);
  notify();
  if (!quiet) toast(on ? t('exclude.done') : t('exclude.undone'));
}

/** Tous les titres masqués, par contexte « album:<id> » ou « playlist:<id> » (synchronisation). */
export function allHidden(): Record<string, string[]> {
  return hiddenMap();
}

/** Pour d'autres modules (profil de goûts) : prévenu à chaque changement. */
export function onLikesChange(fn: () => void) {
  subs.add(fn);
  return () => subs.delete(fn);
}
