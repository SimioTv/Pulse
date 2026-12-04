import type { JellyfinClient } from '../core/jellyfin/client';
import type { Track } from '../core/jellyfin/types';
import type { Lyrics } from '../core/lyrics';
import { openBytes, opaqueId, sealBytes, vaultReady } from '../platform/vault';

/**
 * Pochettes et paroles des titres téléchargés, pour qu'ils restent complets hors ligne.
 * Rangées dans la base locale de l'app (IndexedDB), jamais ailleurs. Une pochette est gardée une fois
 * par album, dans une taille suffisante pour tous les écrans (600 px), puis resservie à toutes les tailles.
 * Contenu chiffré avec la clé du coffre (AES-GCM) ; clés de rangement opaques (HMAC de serveur + élément).
 */

const DB = 'pulse-offline-extras';
const IMAGES = 'images';
const LYRICS = 'lyrics';
const IMAGE_SIZE = 600;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

type ImageRow = { key: string; sealed: Uint8Array<ArrayBuffer>; type: string; bytes: number; tracks: string[] };
type LyricsRow = { key: string; sealed: Uint8Array<ArrayBuffer>; bytes: number; track: string };
/** Lignes en clair des versions 0.7.x, migrées au premier lancement. */
type OldImageRow = { key: string; blob: Blob; bytes: number; tracks: string[] };
type OldLyricsRow = { key: string; lyrics: Lyrics | null; bytes: number };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let dbPromise: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES, { keyPath: 'key' });
        if (!db.objectStoreNames.contains(LYRICS)) db.createObjectStore(LYRICS, { keyPath: 'key' });
      };
      req.onsuccess = () => {
        resolve(req.result);
        void migrate();
      };
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/** Clé d'une image : serveur + élément (la taille et le format n'y entrent pas), rendue opaque. */
function imageKey(host: string, itemId: string) {
  return opaqueId(`img|${host}|${itemId}`);
}

function lyricsKey(host: string, trackId: string) {
  return opaqueId(`lyr|${host}|${trackId}`);
}

/** Chiffre les lignes en clair laissées par la 0.7.x, puis efface les originaux. */
let migrating: Promise<void> | null = null;
function migrate() {
  if (!migrating && vaultReady()) {
    migrating = (async () => {
      try {
        const images = ((await tx<unknown[]>(IMAGES, 'readonly', (s) => s.getAll())) ?? []) as (
          ImageRow | OldImageRow
        )[];
        for (const row of images) {
          if (!('blob' in row)) continue;
          const cut = row.key.lastIndexOf('|');
          const host = row.key.slice(0, cut);
          const id = row.key.slice(cut + 1);
          const sealed = await sealBytes(new Uint8Array(await row.blob.arrayBuffer()));
          const key = await imageKey(host, id);
          await tx(IMAGES, 'readwrite', (s) => {
            s.delete(row.key);
            s.put({ key, sealed, type: row.blob.type, bytes: row.bytes, tracks: row.tracks } satisfies ImageRow);
          });
        }
        const lyrics = ((await tx<unknown[]>(LYRICS, 'readonly', (s) => s.getAll())) ?? []) as (
          LyricsRow | OldLyricsRow
        )[];
        for (const row of lyrics) {
          if (!('lyrics' in row)) continue;
          const cut = row.key.lastIndexOf('|');
          const host = row.key.slice(0, cut);
          const track = row.key.slice(cut + 1);
          const sealed = await sealBytes(encoder.encode(JSON.stringify(row.lyrics)));
          const key = await lyricsKey(host, track);
          await tx(LYRICS, 'readwrite', (s) => {
            s.delete(row.key);
            s.put({ key, sealed, bytes: row.bytes, track } satisfies LyricsRow);
          });
        }
      } catch {
        /* nouvel essai au prochain lancement */
      }
    })();
  }
  return migrating ?? Promise.resolve();
}

/** Retrouve l'élément d'une adresse d'image Jellyfin (…/Items/<id>/Images/Primary?…). */
export function imageItem(url: string): { host: string; id: string } | null {
  try {
    const u = new URL(url);
    const m = /\/Items\/([0-9a-fA-F-]{32,36})\/Images\/Primary/.exec(u.pathname);
    return m ? { host: u.origin, id: m[1].toLowerCase() } : null;
  } catch {
    return null;
  }
}

/** Pochette conservée pour cette adresse, ou null. Le résultat est une adresse locale (blob:). */
const objectUrls = new Map<string, string>();
export async function offlineImage(url: string): Promise<string | null> {
  const it = imageItem(url);
  if (!it) return null;
  if (!vaultReady()) return null;
  const known = objectUrls.get(`${it.host}|${it.id}`);
  if (known) return known;
  try {
    await migrate();
    const key = await imageKey(it.host, it.id);
    const row = (await tx<ImageRow>(IMAGES, 'readonly', (s) => s.get(key))) as ImageRow | undefined;
    if (!row || !row.sealed) return null;
    const local = URL.createObjectURL(new Blob([await openBytes(row.sealed)], { type: row.type }));
    objectUrls.set(`${it.host}|${it.id}`, local);
    return local;
  } catch {
    return null;
  }
}

export async function offlineLyrics(host: string, trackId: string): Promise<Lyrics | null | undefined> {
  if (!vaultReady()) return undefined;
  try {
    await migrate();
    const key = await lyricsKey(host, trackId);
    const row = (await tx<LyricsRow>(LYRICS, 'readonly', (s) => s.get(key))) as LyricsRow | undefined;
    if (!row || !row.sealed) return undefined;
    return JSON.parse(decoder.decode(await openBytes(row.sealed))) as Lyrics | null;
  } catch {
    return undefined;
  }
}

/** Enregistre pochettes et paroles de titres qui viennent d'être mis en téléchargement. */
export async function saveExtras(client: JellyfinClient, tracks: Track[]) {
  // Sans coffre, rien de personnel n'est écrit sur le téléphone.
  if (!vaultReady()) return;
  await migrate();
  const host = new URL(client.session.serverUrl).origin;
  const covers = new Map<string, { id: string; tag?: string; tracks: string[] }>();
  for (const tr of tracks) {
    // Même image que celle affichée par l'app (pochette de l'album, le plus souvent).
    const id = (tr.imageId ?? tr.albumId)?.toLowerCase();
    if (!id) continue;
    const c = covers.get(id) ?? { id, tag: tr.imageTag, tracks: [] };
    c.tracks.push(tr.id);
    covers.set(id, c);
  }

  for (const c of covers.values()) {
    try {
      const key = await imageKey(host, c.id);
      const existing = (await tx<ImageRow>(IMAGES, 'readonly', (s) => s.get(key))) as ImageRow | undefined;
      if (existing) {
        const merged = [...new Set([...existing.tracks, ...c.tracks])];
        await tx(IMAGES, 'readwrite', (s) => s.put({ ...existing, tracks: merged }));
        continue;
      }
      const url = client.imageUrl(c.id, c.tag, IMAGE_SIZE);
      if (!url) continue;
      const res = await fetch(url, { credentials: 'omit', redirect: 'error' });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/') || type.includes('svg')) continue;
      const blob = await res.blob();
      if (blob.size > MAX_IMAGE_BYTES) continue;
      const sealed = await sealBytes(new Uint8Array(await blob.arrayBuffer()));
      await tx(IMAGES, 'readwrite', (s) =>
        s.put({ key, sealed, type, bytes: blob.size, tracks: c.tracks } satisfies ImageRow),
      );
    } catch {
      /* une pochette manquante n'empêche rien */
    }
  }

  for (const tr of tracks) {
    try {
      const key = await lyricsKey(host, tr.id);
      const has = await tx(LYRICS, 'readonly', (s) => s.count(key));
      if (has) continue;
      const lyrics = await client.lyrics(tr.id);
      const plain = encoder.encode(JSON.stringify(lyrics));
      const sealed = await sealBytes(plain);
      await tx(LYRICS, 'readwrite', (s) =>
        s.put({ key, sealed, bytes: lyrics ? plain.length : 0, track: tr.id } satisfies LyricsRow),
      );
    } catch {
      /* réseau coupé : on réessaiera au prochain téléchargement */
    }
  }
}

/** Oublie les extras de titres supprimés (une pochette reste tant qu'un titre téléchargé l'utilise). */
export async function removeExtras(trackIds: string[]) {
  if (!trackIds.length) return;
  const gone = new Set(trackIds);
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction([IMAGES, LYRICS], 'readwrite');
      const images = t.objectStore(IMAGES);
      images.openCursor().onsuccess = (e) => {
        const cur = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cur) return;
        const row = cur.value as ImageRow;
        const left = row.tracks.filter((id) => !gone.has(id));
        if (!left.length) cur.delete();
        else if (left.length !== row.tracks.length) cur.update({ ...row, tracks: left });
        cur.continue();
      };
      const lyrics = t.objectStore(LYRICS);
      lyrics.openCursor().onsuccess = (e) => {
        const cur = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cur) return;
        const row = cur.value as LyricsRow | OldLyricsRow;
        const id = 'track' in row ? row.track : (String(cur.key).split('|').pop() ?? '');
        if (gone.has(id)) cur.delete();
        cur.continue();
      };
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } catch {
    /* ignore */
  }
}

export async function clearExtras() {
  objectUrls.forEach((u) => URL.revokeObjectURL(u));
  objectUrls.clear();
  try {
    await tx(IMAGES, 'readwrite', (s) => s.clear());
    await tx(LYRICS, 'readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}

/** Place occupée par les pochettes et paroles conservées. */
export async function extrasBytes(): Promise<number> {
  let total = 0;
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction([IMAGES, LYRICS], 'readonly');
      for (const name of [IMAGES, LYRICS]) {
        t.objectStore(name).openCursor().onsuccess = (e) => {
          const cur = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cur) return;
          total += (cur.value as { bytes?: number }).bytes ?? 0;
          cur.continue();
        };
      }
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } catch {
    /* ignore */
  }
  return total;
}

/** Chiffre dès le démarrage les extras laissés en clair par la 0.7.x. */
export function migrateExtras(): Promise<void> {
  return open()
    .then(() => migrate())
    .catch(() => undefined);
}
