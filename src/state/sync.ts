import { useSyncExternalStore } from 'react';
import type { JellyfinClient } from '../core/jellyfin/client';
import { remoteKey, unb64 } from '../core/sync/crypto';
import { LEDGER, newerEntries, type Payload } from '../core/sync/merge';
import { docOf, type PrefsStore } from '../core/sync/protocol';
import {
  collect,
  forgetDevice,
  joinProfile,
  profileDocOf,
  publish,
  readProfile,
  type Profile,
} from '../core/sync/profile';
import { deviceInfo } from '../platform/deviceInfo';
import { configureWatch } from '../platform/syncWatch';
import { vaultGet, vaultReady, vaultRemove, vaultSet } from '../platform/vault';
import { exportJournal, onJournalChange, setRemoteJournal } from './journal';
import { allHidden, excludedIds, setExcluded, setHidden } from './likes';
import {
  currentPins,
  defaultSettings,
  getSettings,
  setPin,
  updateSettings,
  validSharedSetting,
  type Settings,
} from './settings';
import { applyRemote, onLedgerChange, readLedger, seedLedger, SHARED_SETTINGS } from './syncLedger';

/**
 * Synchronisation du profil Pulse entre les appareils d'un même compte Jellyfin (réglages communs, goûts,
 * épingles, historique d'écoute). Le profil est rangé dans les préférences Jellyfin du compte, sans
 * chiffrement de bout en bout : tout appareil connecté au compte le rejoint, sans autorisation à donner.
 * Format : voir src/core/sync/profile.ts.
 */

/* ------------------------------------------------------------------ stockage : préférences Jellyfin */

type Dto = Record<string, unknown> & { CustomPrefs?: Record<string, string | null> };

class JellyfinPrefs implements PrefsStore {
  private dtos = new Map<string, Dto>();
  constructor(private client: JellyfinClient) {}

  private params() {
    return { userId: this.client.session.userId, client: 'pulse' };
  }

  async read(doc: string): Promise<Record<string, string>> {
    const dto = await this.client.get<Dto>(`/DisplayPreferences/${encodeURIComponent(doc)}`, this.params());
    this.dtos.set(doc, dto);
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(dto.CustomPrefs ?? {})) if (typeof v === 'string') out[k] = v;
    return out;
  }

  async write(doc: string, prefs: Record<string, string>): Promise<void> {
    let dto = this.dtos.get(doc);
    if (!dto) {
      await this.read(doc);
      dto = this.dtos.get(doc)!;
    }
    await this.client.post(
      `/DisplayPreferences/${encodeURIComponent(doc)}`,
      { ...dto, Client: 'pulse', CustomPrefs: prefs },
      this.params(),
    );
  }
}

/* ------------------------------------------------------------------ état exposé à l'interface */

export type SyncStatus = 'off' | 'starting' | 'linked' | 'error';

export interface SyncState {
  status: SyncStatus;
  lastSync?: number;
}

let state: SyncState = { status: 'off' };
const subs = new Set<() => void>();
function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  subs.forEach((s) => s());
}

export function useSync() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  );
}

/** Pour les modules hors React (télécommande). */
export function onSyncChange(cb: () => void) {
  subs.add(cb);
  return () => void subs.delete(cb);
}

export function getSyncState() {
  return state;
}

/* ------------------------------------------------------------------ mémoire locale (coffre chiffré) */

const V = {
  enabled: 'sync.enabled',
  account: 'sync.account',
  seeded: 'sync.seeded',
  seen: 'sync.seen',
  // Ancienne synchronisation chiffrée (0.9.0 à 0.9.2), nettoyée au premier lancement.
  oldLink: 'sync.link',
  oldPending: 'sync.pending',
  oldNonces: 'sync.nonces',
  oldDevice: 'sync.device',
  oldNotify: 'sync.notify',
} as const;

export function syncEnabled() {
  return vaultGet<boolean>(V.enabled) !== false;
}

/* ------------------------------------------------------------------ moteur */

/** Relecture du profil : toutes les 15 s quand Pulse est affiché, toutes les 2 min sinon. */
const PULL_VISIBLE_MS = 15_000;
const PULL_HIDDEN_MS = 120_000;
/** Un changement local part 2 s plus tard (plusieurs changements rapprochés partent ensemble). */
const PUSH_DELAY_MS = 2_000;

let store: PrefsStore | null = null;
let myDoc = '';
let myId = '';
let myName = '';
let profile: Profile | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let dirty = true;
let lastPush = 0;
let failures = 0;
let unsubs: (() => void)[] = [];

/** Démarre (ou redémarre) la synchronisation pour ce compte. */
export async function startSync(c: JellyfinClient, accountKey: string) {
  stopSync();
  if (!vaultReady()) return;
  store = new JellyfinPrefs(c);
  if (vaultGet<string>(V.account) !== accountKey) {
    // Autre compte ou autre serveur : on repart de zéro (le registre local, lui, est conservé).
    vaultRemove(V.seeded);
    vaultRemove(V.seen);
    vaultSet(V.account, accountKey);
  }
  myId = c.session.deviceId;
  myDoc = await profileDocOf(myId);
  myName = (await deviceInfo()).name;
  void cleanupOldSync(c.session.deviceId);
  unsubs = [
    onLedgerChange(() => markDirty()),
    onJournalChange(() => markDirty()),
    () => document.removeEventListener('visibilitychange', onVisible),
  ];
  document.addEventListener('visibilitychange', onVisible);
  set({ status: syncEnabled() ? 'starting' : 'off' });
  schedule(0);
}

export function stopSync() {
  clearTimeout(timer);
  timer = undefined;
  unsubs.forEach((u) => u());
  unsubs = [];
  store = null;
  profile = null;
  set({ status: 'off' });
}

/** Ancienne synchronisation chiffrée : on vide le document de cet appareil et on oublie les clés locales. */
async function cleanupOldSync(deviceId: string) {
  if (!vaultGet(V.oldLink) && !vaultGet(V.oldPending) && !vaultGet(V.oldDevice)) return;
  try {
    await store?.write(await docOf(deviceId), {});
  } catch {
    return; // hors ligne : on réessaiera au prochain lancement
  }
  for (const k of [V.oldLink, V.oldPending, V.oldNonces, V.oldDevice, V.oldNotify]) vaultRemove(k);
  void configureWatch(false).catch(() => undefined);
}

function onVisible() {
  if (document.visibilityState === 'visible') schedule(0);
}

function markDirty() {
  dirty = true;
  if (state.status === 'linked') schedule(PUSH_DELAY_MS, true);
}

let due = 0;
/** Programme la prochaine synchronisation ; `onlyIfSooner` : ne recule jamais une échéance plus proche. */
function schedule(ms: number, onlyIfSooner = false) {
  if (!store) return;
  const at = Date.now() + ms;
  if (onlyIfSooner && timer && due <= at) return;
  clearTimeout(timer);
  due = at;
  timer = setTimeout(() => void tick(), ms);
}

function nextDelay() {
  const base = document.visibilityState === 'visible' ? PULL_VISIBLE_MS : PULL_HIDDEN_MS;
  return Math.min(base * 2 ** Math.min(failures, 4), 10 * 60_000);
}

async function tick() {
  timer = undefined;
  if (!store || running) return;
  if (!syncEnabled()) {
    set({ status: 'off' });
    return;
  }
  running = true;
  try {
    const info = await deviceInfo();
    profile = await joinProfile(store, myDoc, {
      id: myId,
      name: info.name,
      os: info.os,
      app: info.app,
      at: Date.now(),
    });
    seed();
    if (state.status !== 'linked') set({ status: 'linked' });
    await syncData();
    failures = 0;
  } catch (e) {
    failures++;
    console.warn('sync', e);
    if (state.status === 'starting') set({ status: 'error' });
  } finally {
    running = false;
    if (store) schedule(nextDelay());
  }
}

async function syncData() {
  const s = store!;
  const p = profile!;
  const seen = vaultGet<Record<string, number>>(V.seen) ?? {};
  const others = await collect(s, p, myDoc, seen);
  for (const { deviceId, doc, at, payload } of others) {
    applyPayload(payload);
    await setRemoteJournal(deviceId, payload.journal);
    seen[doc] = at;
  }
  if (others.length) vaultSet(V.seen, seen);
  const now = Date.now();
  if (dirty || now - lastPush > 30 * 60_000) {
    dirty = false;
    const payload: Payload = { v: 1, at: now, ledger: readLedger(), journal: await exportJournal() };
    await publish(s, myDoc, payload);
    lastPush = now;
  }
  set({ lastSync: Date.now() });
}

/** État déjà présent sur cet appareil, publié à la première synchronisation (daté « très ancien »). */
function seed() {
  if (vaultGet<boolean>(V.seeded)) return;
  const entries: Record<string, unknown> = {};
  const cur = getSettings();
  const def = defaultSettings();
  for (const k of SHARED_SETTINGS) if (cur[k] !== def[k]) entries[`s:${k}`] = cur[k];
  for (const [ctx, ids] of Object.entries(allHidden())) for (const id of ids) entries[`h:${ctx}:${id}`] = true;
  for (const id of excludedIds()) entries[`x:${id}`] = true;
  for (const id of currentPins()) entries[`p:${id}`] = true;
  seedLedger(entries);
  vaultSet(V.seeded, true);
}

function applyPayload(p: Payload) {
  const changes = newerEntries(readLedger(), p.ledger);
  applyRemote(changes, (key, e) => {
    if (key.startsWith(LEDGER.setting)) {
      const k = key.slice(2) as keyof Settings;
      if (!(SHARED_SETTINGS as readonly string[]).includes(k)) throw new Error('réglage non partagé');
      const v = e.v === null ? defaultSettings()[k] : validSharedSetting(k, e.v);
      if (v === undefined) throw new Error('valeur refusée');
      updateSettings({ [k]: v } as Partial<Settings>);
    } else if (key.startsWith(LEDGER.hidden)) {
      const [type, id, track] = key.slice(2).split(':');
      if ((type !== 'album' && type !== 'playlist') || !id || !track) throw new Error('clé invalide');
      setHidden({ type, id }, track, e.v === true, true);
    } else if (key.startsWith(LEDGER.excluded)) {
      setExcluded(key.slice(2), e.v === true, true);
    } else if (key.startsWith(LEDGER.pin)) {
      setPin(key.slice(2), e.v === true);
    } else if (key === LEDGER.journalCleared) {
      if (typeof e.v !== 'number') throw new Error('valeur refusée');
    } else {
      throw new Error('clé inconnue');
    }
  });
}

/* ------------------------------------------------------------------ actions de l'interface */

/** Relance une synchronisation tout de suite (ouverture de la bibliothèque, retour au premier plan…). */
export function syncNow() {
  schedule(0);
}

export async function setSyncEnabled(on: boolean) {
  vaultSet(V.enabled, on);
  if (on) {
    set({ status: 'starting' });
    schedule(0);
    return;
  }
  // Désactivation : cet appareil quitte le profil (ses données sur le serveur sont retirées).
  if (store) {
    try {
      await forgetDevice(store, myDoc);
    } catch {
      /* hors ligne : l'appareil restera listé, sans données à jour */
    }
  }
  set({ status: 'off' });
}

export async function devices() {
  if (!store) return [];
  const p = await readProfile(store);
  if (!p) return [];
  return Object.entries(p.devices)
    .map(([doc, d]) => ({ doc, ...d, me: doc === myDoc }))
    .sort((a, b) => Number(b.me) - Number(a.me) || b.at - a.at);
}

/** Retire un autre appareil du profil (il y revient s'il se reconnecte avec la synchronisation activée). */
export async function removeOtherDevice(doc: string) {
  if (!store || doc === myDoc) return;
  await forgetDevice(store, doc);
}

/* ------------------------------------------------------------------ télécommande */

let remoteCache: { profileId: string; key: CryptoKey; raw: string } | null = null;

/**
 * Ce qu'il faut à la télécommande : la clé de commande du profil (dérivée), l'identifiant et le nom
 * de cet appareil. `null` tant que la synchronisation n'est pas active.
 */
export async function remoteContext(): Promise<{
  profileId: string;
  key: CryptoKey;
  deviceId: string;
  name: string;
} | null> {
  const p = profile;
  if (!p || state.status !== 'linked') return null;
  if (!remoteCache || remoteCache.profileId !== p.id || remoteCache.raw !== p.remote) {
    remoteCache = { profileId: p.id, key: await remoteKey(unb64(p.remote), p.id), raw: p.remote };
  }
  return { profileId: p.id, key: remoteCache.key, deviceId: myId, name: myName };
}

/** Autres appareils du profil, avec leur fiche (pour la télécommande). */
export async function approvedDevices() {
  if (!store || state.status !== 'linked') return [];
  const p = profile ?? (await readProfile(store));
  if (!p) return [];
  return Object.entries(p.devices)
    .filter(([, d]) => d.id !== myId)
    .map(([doc, d]) => ({ doc, id: d.id, card: { name: d.name, os: d.os, app: d.app } }));
}
