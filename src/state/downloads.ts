import { useSyncExternalStore } from 'react';
import type { JellyfinClient } from '../core/jellyfin/client';
import type { Album, Playlist, Track } from '../core/jellyfin/types';
import { Downloads, type NativeDownload } from '../platform/downloads';
import { getSettings, onSettingsChange, quotaLabel } from './settings';
import { toast } from './toast';
import { estimateTrackBytes, fitInQuota, GB } from '../core/quota';
import { locale, t } from '../i18n';

/**
 * Bibliothèque hors ligne.
 * - Les fichiers audio sont gérés par le service natif (cache privé de l'app).
 * - Les métadonnées (titres, albums, playlists) sont gardées ici pour naviguer sans connexion.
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

const KEY = 'pulse.offline';
let db: OfflineDb = load();
const states = new Map<string, NativeDownload>();
let version = 0;
let usedBytes = 0;
let freeBytes = 0;
let totalBytes = 0;
let waitingForWifi = false;
const subs = new Set<() => void>();
let pollTimer: ReturnType<typeof setInterval> | undefined;

function load(): OfflineDb {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { tracks: {}, collections: {}, singles: [], ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { tracks: {}, collections: {}, singles: [] };
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    toast(t('downloads.storageFull'));
  }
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

/* ------------------------------------------------------------------ lecture */

export function isDownloaded(trackId: string) {
  return states.get(trackId)?.state === 'done';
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
  const items = accepted.map((tr) => ({ id: tr.id, url: client.downloadUrl(tr, quality), data: JSON.stringify(tr) }));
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

export async function downloadCollection(
  client: JellyfinClient,
  coll: Omit<OfflineCollection, 'trackIds' | 'addedAt'>,
  tracks: Track[],
) {
  for (const tr of tracks) db.tracks[tr.id] = tr;
  db.collections[coll.id] = { ...coll, trackIds: tracks.map((tr) => tr.id), addedAt: Date.now() };
  save();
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
  if (orphans.length) {
    try {
      await Downloads.remove({ ids: orphans });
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

export async function removeAllDownloads() {
  db = { tracks: {}, collections: {}, singles: [] };
  save();
  states.clear();
  try {
    await Downloads.removeAll();
  } catch {
    /* ignore */
  }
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
  return trackId ? states.get(trackId) : undefined;
}

export type CollectionStatus = { state: 'none' | 'downloading' | 'done' | 'partial'; percent: number };

export function collectionStatus(trackIds: string[]): CollectionStatus {
  if (!trackIds.length) return { state: 'none', percent: 0 };
  let done = 0;
  let active = 0;
  let pctSum = 0;
  for (const id of trackIds) {
    const d = states.get(id);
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
    usedBytes,
    quotaBytes: quotaBytes(),
    freeBytes,
    totalBytes,
    waitingForWifi,
    count: [...states.values()].filter((d) => d.state === 'done').length,
  };
}

export function formatBytes(n: number) {
  if (n < 1024 * 1024) return t('units.kb', { v: Math.round(n / 1024) });
  if (n < 1024 * 1024 * 1024) return t('units.mb', { v: Math.round(n / 1024 / 1024) });
  const gb = (n / 1024 / 1024 / 1024).toLocaleString(locale(), { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  return t('units.gb', { v: gb });
}
