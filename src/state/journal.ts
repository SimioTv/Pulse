import type { Track } from '../core/jellyfin/types';
import type { Listen, ListenTrack } from '../core/recap';
import { openBytes, opaqueId, sealBytes, vaultGet, vaultReady, vaultSet } from '../platform/vault';
import type { MonthData } from '../core/sync/merge';
import { journalClearedAt, recordChange } from './syncLedger';

/**
 * Journal d'écoute, pour le récap du mois et de l'année. Jellyfin ne garde pas l'historique de chaque écoute :
 * Pulse le tient lui-même, sur le téléphone, par compte et par mois.
 *  - Une écoute compte une fois le titre vraiment écouté : la moitié ou 4 minutes, au moins 30 s (core/listen.ts).
 *  - Chaque mois est une entrée chiffrée (AES-GCM, clé du coffre) dans la base locale de l'app (IndexedDB),
 *    rangée sous un nom opaque (HMAC du compte et du mois). Sans coffre, rien n'est écrit.
 */

const DB = 'pulse-journal';
const STORE = 'months';

interface Month {
  listens: Listen[];
  tracks: Record<string, ListenTrack>;
}

let account: string | undefined;
const cache = new Map<string, Month>();
const dirty = new Set<string>();
/** Mois de cet appareil qu'on n'a pas réussi à lire : on n'y écrit rien, pour ne jamais écraser le vrai. */
const unreadable = new Set<string>();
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
  unreadable.clear();
}

async function slot(ym: string) {
  return opaqueId(`journal|${account}|${ym}`);
}

/** Écoutes reçues d'un autre appareil (synchronisation) : rangées à part, sous un nom opaque. */
async function remoteSlot(deviceId: string, ym: string) {
  return opaqueId(`journal-remote|${account}|${deviceId}|${ym}`);
}

async function load(ym: string, remote?: string): Promise<Month> {
  const cacheKey = remote ? `${remote}|${ym}` : ym;
  const known = cache.get(cacheKey);
  if (known) return known;
  const empty: Month = { listens: [], tracks: {} };
  if (!account || !vaultReady()) return empty;
  try {
    const key = remote ? await remoteSlot(remote, ym) : await slot(ym);
    const rec =
      (await req<{ key: string; sealed: Uint8Array<ArrayBuffer> } | undefined>('readonly', (s) => s.get(key))) ??
      undefined;
    const month = rec ? (JSON.parse(decoder.decode(await openBytes(rec.sealed))) as Month) : empty;
    const valid: Month = {
      listens: Array.isArray(month.listens) ? month.listens.filter((l) => Array.isArray(l) && l.length === 3) : [],
      tracks: month.tracks && typeof month.tracks === 'object' ? month.tracks : {},
    };
    cache.set(cacheKey, valid);
    if (!remote) unreadable.delete(ym);
    return valid;
  } catch {
    // Lecture ratée (base momentanément indisponible, donnée abîmée) : rien en cache, on réessaiera ;
    // et tant que ce mois n'a pas été lu, aucune écoute n'y est écrite (elle écraserait tout le mois).
    if (!remote) unreadable.add(ym);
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

const changeSubs = new Set<() => void>();
/** Prévenu quand une écoute est ajoutée (synchronisation). */
export function onJournalChange(fn: () => void) {
  changeSubs.add(fn);
  return () => {
    changeSubs.delete(fn);
  };
}

function schedule(ym: string) {
  dirty.add(ym);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void flushJournal(), 2000);
  changeSubs.forEach((f) => f());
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
  if (unreadable.has(ym)) return null;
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

const REMOTES = 'sync.remoteJournals';
function remoteDevices(): string[] {
  const v = vaultGet<string[]>(REMOTES);
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 32) : [];
}

/** Écoutes d'un mois (« 2026-12 ») ou d'une année (« 2026 »), sur tous les appareils synchronisés. */
export async function listensFor(period: string): Promise<{ listens: Listen[]; tracks: Record<string, ListenTrack> }> {
  const months =
    period.length === 4
      ? Array.from({ length: 12 }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`)
      : [period];
  const listens: Listen[] = [];
  const tracks: Record<string, ListenTrack> = {};
  const cleared = journalClearedAt();
  const sources: (string | undefined)[] = [undefined, ...remoteDevices()];
  for (const ym of months) {
    for (const src of sources) {
      const m = await load(ym, src);
      listens.push(...m.listens.filter((l) => l[0] >= cleared));
      Object.assign(tracks, m.tracks);
    }
  }
  return { listens, tracks };
}

/** Les 24 derniers mois de CET appareil, pour les publier aux autres (chiffrés). */
export async function exportJournal(now = Date.now()): Promise<Record<string, MonthData>> {
  const out: Record<string, MonthData> = {};
  const cleared = journalClearedAt();
  const d = new Date(now);
  for (let i = 0; i < 24; i++) {
    const ym = monthOf(new Date(d.getFullYear(), d.getMonth() - i, 15).getTime());
    const m = await load(ym);
    const listens = m.listens.filter((l) => l[0] >= cleared);
    if (!listens.length) continue;
    const used = new Set(listens.map((l) => l[1]));
    const tracks: Record<string, ListenTrack> = {};
    for (const id of used) if (m.tracks[id]) tracks[id] = m.tracks[id];
    out[ym] = { listens, tracks: tracks as unknown as MonthData['tracks'] };
  }
  return out;
}

/** Remplace les écoutes connues d'un autre appareil par celles qu'il vient de publier. */
export async function setRemoteJournal(deviceId: string, months: Record<string, MonthData>) {
  if (!account || !vaultReady()) return;
  const list = remoteDevices();
  if (!list.includes(deviceId)) vaultSet(REMOTES, [...list, deviceId]);
  for (const [ym, m] of Object.entries(months)) {
    const month: Month = { listens: m.listens, tracks: m.tracks as unknown as Record<string, ListenTrack> };
    cache.set(`${deviceId}|${ym}`, month);
    try {
      const key = await remoteSlot(deviceId, ym);
      const sealed = await sealBytes(encoder.encode(JSON.stringify(month)));
      await req('readwrite', (s) => s.put({ key, sealed }));
    } catch {
      /* réessayé à la prochaine synchronisation */
    }
  }
}

/** Efface tout le journal (tous les comptes) : bouton des réglages. Les autres appareils l'effacent aussi. */
export async function clearJournal() {
  recordChange('j:cleared', Date.now());
  cache.clear();
  dirty.clear();
  unreadable.clear();
  try {
    await req('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}
