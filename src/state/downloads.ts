import { useSyncExternalStore } from 'react';
import { clearExtras, extrasBytes, removeExtras, saveExtras } from './offlineExtras';
import type { JellyfinClient } from '../core/jellyfin/client';
import type { Album, Playlist, Track } from '../core/jellyfin/types';
import { Downloads, type NativeDownload } from '../platform/downloads';
import { getSettings, onSettingsChange, quotaLabel } from './settings';
import { toast } from './toast';
import { onVaultWriteError, vaultGet, vaultNames, vaultReady, vaultRemove, vaultSet } from '../platform/vault';
import { estimateTrackBytes, fitInQuota, GB } from '../core/quota';
import { locale, t } from '../i18n';

/**
 * Bibliothèque hors ligne.
 * - Les fichiers audio sont gérés par le service natif (cache privé de l'app), une seule copie par titre.
 * - Les métadonnées (titres, albums, playlists) sont gardées ici pour naviguer sans connexion,
 *   séparément pour chaque compte (serveur + utilisateur) : un compte ne voit que ses propres téléchargements.
 *   Un fichier partagé par deux comptes du même serveur n'est supprimé que lorsque plus aucun ne l'utilise.
 */

export interface OfflineCollection {
  id: string;
  type: 'album' | 'playlist' | 'liked';
  name: string;
  subtitle: string;
  imageId?: string;
  imageTag?: string;
  trackIds: string[];
  addedAt: number;
  album?: Album;
  playlist?: Playlist;
}

interface OfflineDb {
  tracks: Record<string, Track>;
  collections: Record<string, OfflineCollection>;
  singles: string[];
}

/** Noms dans le coffre chiffré (bibliothèque hors ligne d'un compte, et celle des versions ≤ 0.6). */
const OFFLINE = 'offline:';
const OFFLINE_LEGACY = 'offline-legacy';
const empty = (): OfflineDb => ({ tracks: {}, collections: {}, singles: [] });
/** Compte connecté (« utilisateur@serveur ») ; aucun tant que la session n'est pas chargée. */
let account: string | undefined;
let db: OfflineDb = empty();
const states = new Map<string, NativeDownload>();
let version = 0;
let usedBytes = 0;
let freeBytes = 0;
let totalBytes = 0;
let waitingForWifi = false;
let extraBytes = 0;

/** Recalcule la place des pochettes et paroles conservées. */
async function refreshExtras() {
  extraBytes = await extrasBytes();
  notify();
}
const subs = new Set<() => void>();
let pollTimer: ReturnType<typeof setInterval> | undefined;

function parse(stored: unknown): OfflineDb | undefined {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return undefined;
  const db = { ...empty(), ...(stored as Partial<OfflineDb>) };
  return db.tracks && typeof db.tracks === 'object' ? db : undefined;
}

function load(key: string): OfflineDb {
  let stored = vaultGet<OfflineDb>(OFFLINE + key);
  if (!stored) {
    // Versions ≤ 0.6 : une seule bibliothèque, rattachée au premier compte qui se connecte.
    stored = vaultGet<OfflineDb>(OFFLINE_LEGACY);
    if (stored) {
      vaultSet(OFFLINE + key, stored);
      vaultRemove(OFFLINE_LEGACY);
    }
  }
  return parse(stored) ?? empty();
}

function save() {
  if (!account) return;
  vaultSet(OFFLINE + account, db);
}

/** Identifiant de compte : utilisateur Jellyfin + hôte du serveur. */
export function accountKey(serverUrl: string, userId: string) {
  let host = serverUrl;
  try {
    host = new URL(serverUrl).host;
  } catch {
    /* adresse déjà normalisée */
  }
  return `${userId}@${host}`.toLowerCase();
}

/** Change de bibliothèque hors ligne quand le compte connecté change. */
export function setDownloadsAccount(key: string | undefined) {
  if (key === account) return;
  account = key;
  db = key ? load(key) : empty();
  notify();
}

/** Titres téléchargés par les autres comptes de ce téléphone (leurs fichiers ne doivent pas être supprimés). */
function usedByOtherAccounts(): Set<string> {
  const ids = new Set<string>();
  for (const name of vaultNames(OFFLINE)) {
    if (name === OFFLINE + account) continue;
    const other = parse(vaultGet(name));
    if (other) for (const id of Object.keys(other.tracks)) ids.add(id);
  }
  return ids;
}

/** État natif d'un titre, seulement s'il appartient à la bibliothèque du compte connecté. */
function ownState(trackId: string) {
  return db.tracks[trackId] ? states.get(trackId) : undefined;
}

function notify() {
  version++;
  subs.forEach((s) => s());
}

function anyActive() {
  for (const d of states.values()) if (d.state === 'downloading' || d.state === 'queued') return true;
  return false;
}

async function refresh() {
  try {
    const r = await Downloads.list();
    states.clear();
    for (const d of r.items) states.set(d.id, d);
    usedBytes = r.bytes;
    freeBytes = r.freeBytes ?? 0;
    totalBytes = r.totalBytes ?? 0;
    waitingForWifi = r.waitingForWifi;
    notify();
  } catch {
    /* ignore */
  }
  ensurePolling();
}

function ensurePolling() {
  if (anyActive()) {
    if (!pollTimer) pollTimer = setInterval(() => void refresh(), 1500);
  } else if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

let initialized = false;
export async function initDownloads() {
  if (initialized) return;
  initialized = true;
  onVaultWriteError((name) => {
    if (name.startsWith(OFFLINE)) toast(t('downloads.storageFull'));
  });
  void refreshExtras();
  try {
    await Downloads.setWifiOnly({ value: getSettings().downloadWifiOnly });
    await Downloads.addListener('download', (d) => {
      if (d.state === 'removed') states.delete(d.id);
      else states.set(d.id, { ...(states.get(d.id) ?? {}), ...d });
      notify();
      ensurePolling();
      if (d.state === 'failed') toast(t('downloads.failed'));
    });
  } catch {
    /* plugin indisponible */
  }
  onSettingsChange((s, prev) => {
    if (s.downloadWifiOnly !== prev.downloadWifiOnly) {
      void Downloads.setWifiOnly({ value: s.downloadWifiOnly }).then(refresh);
    }
  });
  await refresh();
}

/* ------------------------------------------------------------------ fichiers orphelins */

/**
 * Titres présents sur le téléphone mais dans aucune bibliothèque hors ligne : cela arrive si le coffre
 * chiffré a été perdu (réinitialisation du Keystore). Ils sont rendus au compte connecté, en « titres »,
 * avec leurs informations reprises du serveur ; ceux que le serveur ne connaît plus sont supprimés.
 */
let recovering = false;
export async function recoverOrphans(client: JellyfinClient) {
  if (recovering || !account || !vaultReady()) return;
  recovering = true;
  try {
    if (!states.size) await refresh();
    const known = usedByOtherAccounts();
    for (const id of Object.keys(db.tracks)) known.add(id);
    const orphans = [...states.keys()].filter((id) => !known.has(id));
    if (!orphans.length) return;
    const found: Track[] = [];
    for (let i = 0; i < orphans.length; i += 100) found.push(...(await client.tracksByIds(orphans.slice(i, i + 100))));
    for (const tr of found) {
      db.tracks[tr.id] = tr;
      if (!db.singles.includes(tr.id)) db.singles.push(tr.id);
    }
    save();
    notify();
    keepExtras(client, found);
    const gone = orphans.filter((id) => !found.some((tr) => tr.id === id));
    if (gone.length) await Downloads.remove({ ids: gone });
    if (found.length) toast(t('downloads.recovered', { n: found.length }));
  } catch {
    /* hors ligne : nouvel essai au prochain lancement */
  } finally {
    recovering = false;
  }
}

/* ------------------------------------------------------------------ lecture */

export function isDownloaded(trackId: string) {
  return ownState(trackId)?.state === 'done';
}

export function getOfflineTrack(trackId: string) {
  return db.tracks[trackId];
}

export function getOfflineCollection(id: string) {
  const c = db.collections[id];
  if (!c) return undefined;
  return { collection: c, tracks: c.trackIds.map((tr) => db.tracks[tr]).filter((t): t is Track => !!t) };
}

/* ------------------------------------------------------------------ actions */

/** Octets déjà occupés + octets encore attendus pour les téléchargements en cours. */
function committedBytes() {
  const quality = getSettings().downloadQuality;
  let pending = 0;
  for (const d of states.values()) {
    if (d.state !== 'queued' && d.state !== 'downloading') continue;
    const t = db.tracks[d.id];
    if (t) pending += Math.max(0, estimateTrackBytes(t, quality) - (d.bytes || 0));
  }
  return usedBytes + pending;
}

export function quotaBytes() {
  return Math.max(0, getSettings().downloadQuotaGb) * GB;
}

/** Lance les téléchargements qui tiennent dans le quota ; renvoie ceux qui ont été écartés. */
async function enqueue(client: JellyfinClient, tracks: Track[]) {
  const quality = getSettings().downloadQuality;
  const wanted = tracks.filter((tr) => {
    const st = states.get(tr.id)?.state;
    return st !== 'done' && st !== 'downloading' && st !== 'queued';
  });
  const { accepted, rejected } = fitInQuota(
    wanted,
    (tr) => estimateTrackBytes(tr, quality),
    committedBytes(),
    quotaBytes(),
  );
  // Rien d'autre que l'identifiant et l'adresse : l'index natif des téléchargements n'est pas chiffré.
  const items = accepted.map((tr) => ({ id: tr.id, url: client.downloadUrl(tr, quality) }));
  for (const it of items) states.set(it.id, { id: it.id, state: 'queued', percent: 0, bytes: 0 });
  notify();
  ensurePolling();
  if (items.length) await Downloads.add({ items });
  return { added: accepted.length, skipped: rejected };
}

function quotaToast(added: number, skipped: Track[], okMessage: string) {
  if (!skipped.length) return toast(okMessage);
  const limit = quotaLabel(getSettings().downloadQuotaGb);
  toast(
    added
      ? t('downloads.quotaPartial', { limit, n: added, skipped: skipped.length })
      : t('downloads.quotaFull', { limit }),
  );
}

function keepExtras(client: JellyfinClient, tracks: Track[]) {
  if (getSettings().downloadExtras) void saveExtras(client, tracks);
}

export async function downloadCollection(
  client: JellyfinClient,
  coll: Omit<OfflineCollection, 'trackIds' | 'addedAt'>,
  tracks: Track[],
) {
  for (const tr of tracks) db.tracks[tr.id] = tr;
  db.collections[coll.id] = { ...coll, trackIds: tracks.map((tr) => tr.id), addedAt: Date.now() };
  save();
  keepExtras(client, tracks);
  try {
    const { added, skipped } = await enqueue(client, tracks);
    quotaToast(
      added,
      skipped,
      getSettings().downloadWifiOnly
        ? t('downloads.startedWifi', { n: tracks.length })
        : t('downloads.started', { n: tracks.length }),
    );
  } catch (e) {
    toast((e as Error).message || t('downloads.impossible'));
  }
}

export async function downloadTracks(client: JellyfinClient, tracks: Track[]) {
  for (const tr of tracks) {
    db.tracks[tr.id] = tr;
    if (!db.singles.includes(tr.id)) db.singles.push(tr.id);
  }
  save();
  keepExtras(client, tracks);
  try {
    const { added, skipped } = await enqueue(client, tracks);
    if (skipped.length) {
      // Les titres isolés qui ne tiennent pas ne restent pas marqués « à télécharger ».
      db.singles = db.singles.filter((id) => !skipped.some((tr) => tr.id === id));
      for (const tr of skipped) if (!stillReferenced(tr.id)) delete db.tracks[tr.id];
      save();
      notify();
    }
    quotaToast(
      added,
      skipped,
      tracks.length > 1 ? t('downloads.started', { n: tracks.length }) : t('downloads.startedOne'),
    );
  } catch (e) {
    toast((e as Error).message || t('downloads.impossible'));
  }
}

function stillReferenced(trackId: string) {
  if (db.singles.includes(trackId)) return true;
  return Object.values(db.collections).some((c) => c.trackIds.includes(trackId));
}

async function purge(trackIds: string[]) {
  const orphans = trackIds.filter((id) => !stillReferenced(id));
  for (const id of orphans) delete db.tracks[id];
  save();
  notify();
  void removeExtras(orphans).then(refreshExtras);
  const others = usedByOtherAccounts();
  const files = orphans.filter((id) => !others.has(id));
  if (files.length) {
    try {
      await Downloads.remove({ ids: files });
    } catch {
      /* ignore */
    }
  }
}

export async function removeCollection(id: string) {
  const c = db.collections[id];
  if (!c) return;
  delete db.collections[id];
  await purge(c.trackIds);
  toast(t('downloads.removed'));
}

export async function removeTrack(trackId: string) {
  db.singles = db.singles.filter((tr) => tr !== trackId);
  // Retire aussi le titre des collections téléchargées pour libérer réellement l'espace.
  for (const c of Object.values(db.collections)) c.trackIds = c.trackIds.filter((tr) => tr !== trackId);
  await purge([trackId]);
  toast(t('downloads.removed'));
}

/** Supprime les téléchargements du compte connecté (les fichiers encore utilisés par un autre compte restent). */
export async function removeAllDownloads() {
  const mine = Object.keys(db.tracks);
  db = empty();
  save();
  const others = usedByOtherAccounts();
  try {
    if (others.size === 0) {
      // Seul compte du téléphone : nettoyage complet, fichiers orphelins compris.
      states.clear();
      await Downloads.removeAll();
    } else {
      const files = mine.filter((id) => !others.has(id));
      if (files.length) await Downloads.remove({ ids: files });
    }
  } catch {
    /* ignore */
  }
  if (others.size === 0) await clearExtras();
  else await removeExtras(mine.filter((id) => !others.has(id)));
  void refreshExtras();
  await refresh();
  toast(t('downloads.allRemoved'));
}

/* ------------------------------------------------------------------ hooks */

function useVersion() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => version,
  );
}

export function useTrackDownload(trackId: string | undefined) {
  useVersion();
  return trackId ? ownState(trackId) : undefined;
}

export type CollectionStatus = { state: 'none' | 'downloading' | 'done' | 'partial'; percent: number };

export function collectionStatus(trackIds: string[]): CollectionStatus {
  if (!trackIds.length) return { state: 'none', percent: 0 };
  let done = 0;
  let active = 0;
  let pctSum = 0;
  for (const id of trackIds) {
    const d = ownState(id);
    if (!d) continue;
    if (d.state === 'done') {
      done++;
      pctSum += 100;
    } else if (d.state === 'downloading' || d.state === 'queued') {
      active++;
      pctSum += d.percent || 0;
    }
  }
  const percent = Math.round(pctSum / trackIds.length);
  if (done === trackIds.length) return { state: 'done', percent: 100 };
  if (active > 0) return { state: 'downloading', percent };
  if (done > 0) return { state: 'partial', percent };
  return { state: 'none', percent: 0 };
}

export function useCollectionDownload(collectionId: string, trackIds: string[]) {
  useVersion();
  const registered = !!db.collections[collectionId];
  const status = collectionStatus(trackIds);
  return { ...status, registered };
}

export function useOfflineLibrary() {
  useVersion();
  return {
    collections: Object.values(db.collections).sort((a, b) => b.addedAt - a.addedAt),
    singles: db.singles.map((id) => db.tracks[id]).filter((t): t is Track => !!t),
    tracks: db.tracks,
    usedBytes: usedBytes + extraBytes,
    quotaBytes: quotaBytes(),
    freeBytes,
    totalBytes,
    // « En attente du Wi-Fi » seulement s'il reste vraiment quelque chose à télécharger.
    waitingForWifi: waitingForWifi && anyActive(),
    count: Object.keys(db.tracks).filter((id) => states.get(id)?.state === 'done').length,
  };
}

export function formatBytes(n: number) {
  if (n < 1024 * 1024) return t('units.kb', { v: Math.round(n / 1024) });
  if (n < 1024 * 1024 * 1024) return t('units.mb', { v: Math.round(n / 1024 / 1024) });
  const gb = (n / 1024 / 1024 / 1024).toLocaleString(locale(), { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  return t('units.gb', { v: gb });
}
