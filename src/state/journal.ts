import type { Track } from '../core/jellyfin/types';
import type { Listen, ListenTrack } from '../core/recap';
import { openBytes, opaqueId, sealBytes, vaultReady } from '../platform/vault';

/**
 * Journal d'écoute, pour le récap du mois et de l'année. Jellyfin ne garde pas l'historique de chaque écoute :
 * Pulse le tient lui-même, sur le téléphone, par compte et par mois.
 *  - Une écoute compte à partir de 30 secondes (comme chez Spotify).
 *  - Chaque mois est une entrée chiffrée (AES-GCM, clé du coffre) dans la base locale de l'app (IndexedDB),
 *    rangée sous un nom opaque (HMAC du compte et du mois). Sans coffre, rien n'est écrit.
 */

const DB = 'pulse-journal';
const STORE = 'months';
export const MIN_LISTEN_MS = 30_000;

interface Month {
  listens: Listen[];
  tracks: Record<string, ListenTrack>;
}

let account: string | undefined;
const cache = new Map<string, Month>();
const dirty = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

let dbPromise: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

function req<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const r = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(r.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/** « 2026-12 » pour une date. */
export function monthOf(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function setJournalAccount(key: string | undefined) {
  if (key === account) return;
  void flushJournal();
  account = key;
  cache.clear();
}

async function slot(ym: string) {
  return opaqueId(`journal|${account}|${ym}`);
}

async function load(ym: string): Promise<Month> {
  const known = cache.get(ym);
  if (known) return known;
  const empty: Month = { listens: [], tracks: {} };
  if (!account || !vaultReady()) return empty;
  try {
    const key = await slot(ym);
    const rec =
      (await req<{ key: string; sealed: Uint8Array<ArrayBuffer> } | undefined>('readonly', (s) => s.get(key))) ??
      undefined;
    const month = rec ? (JSON.parse(decoder.decode(await openBytes(rec.sealed))) as Month) : empty;
    const valid: Month = {
      listens: Array.isArray(month.listens) ? month.listens.filter((l) => Array.isArray(l) && l.length === 3) : [],
      tracks: month.tracks && typeof month.tracks === 'object' ? month.tracks : {},
    };
    cache.set(ym, valid);
    return valid;
  } catch {
    cache.set(ym, empty);
    return empty;
  }
}

export async function flushJournal() {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  if (!account || !vaultReady()) return;
  const months = [...dirty];
  dirty.clear();
  for (const ym of months) {
    const m = cache.get(ym);
    if (!m) continue;
    try {
      const key = await slot(ym);
      const sealed = await sealBytes(encoder.encode(JSON.stringify(m)));
      await req('readwrite', (s) => s.put({ key, sealed }));
    } catch {
      dirty.add(ym); // nouvel essai à la prochaine écriture
    }
  }
}

function schedule(ym: string) {
  dirty.add(ym);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void flushJournal(), 2000);
}

function slim(tr: Track): ListenTrack {
  return {
    title: tr.title,
    artist: tr.artist,
    artistId: tr.artistId,
    album: tr.album,
    albumId: tr.albumId,
    imageId: tr.imageId,
    imageTag: tr.imageTag,
    genres: tr.genres?.slice(0, 4),
  };
}

/** Enregistre une écoute (titre, début, durée écoutée). Renvoie son rang, pour la mettre à jour ensuite. */
export async function logListen(
  tr: Track,
  startedAt: number,
  ms: number,
): Promise<{ ym: string; index: number } | null> {
  if (!account || !vaultReady()) return null;
  const ym = monthOf(startedAt);
  const m = await load(ym);
  m.tracks[tr.id] = slim(tr);
  m.listens.push([startedAt, tr.id, Math.round(ms)]);
  schedule(ym);
  return { ym, index: m.listens.length - 1 };
}

/** Met à jour la durée écoutée d'une écoute déjà enregistrée (le titre a continué après 30 s). */
export async function updateListen(ref: { ym: string; index: number }, ms: number) {
  const m = await load(ref.ym);
  const l = m.listens[ref.index];
  if (!l) return;
  l[2] = Math.max(l[2], Math.round(ms));
  schedule(ref.ym);
}

/** Écoutes d'un mois (« 2026-12 ») ou d'une année (« 2026 »). */
export async function listensFor(period: string): Promise<{ listens: Listen[]; tracks: Record<string, ListenTrack> }> {
  const months =
    period.length === 4
      ? Array.from({ length: 12 }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`)
      : [period];
  const listens: Listen[] = [];
  const tracks: Record<string, ListenTrack> = {};
  for (const ym of months) {
    const m = await load(ym);
    listens.push(...m.listens);
    Object.assign(tracks, m.tracks);
  }
  return { listens, tracks };
}

/** Efface tout le journal (tous les comptes) : bouton des réglages. */
export async function clearJournal() {
  cache.clear();
  dirty.clear();
  try {
    await req('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}
