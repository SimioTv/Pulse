import { useSyncExternalStore } from 'react';
import type { JellyfinClient } from '../core/jellyfin/client';
import { b64, generateDeviceKeys, newRecoveryCode, remoteKey, unb64, type DeviceKeys } from '../core/sync/crypto';
import { LEDGER, newerEntries, type Payload } from '../core/sync/merge';
import {
  announce,
  approve,
  checkPending,
  createProfile,
  deny,
  docOf,
  joinWithRecovery,
  listDevices,
  pull,
  push,
  readIndex,
  removeDevice,
  scanRequests,
  setRecovery,
  type Card,
  type Me,
  type Pin,
  type PrefsStore,
  type Request,
} from '../core/sync/protocol';
import { deviceInfo } from '../platform/deviceInfo';
import { canNotify, configureWatch, requestNotify } from '../platform/syncWatch';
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
 * Synchronisation chiffrée de bout en bout entre les appareils Pulse d'un même compte Jellyfin
 * (réglages communs, goûts, épingles, historique d'écoute). Les données passent par les préférences
 * Jellyfin de l'utilisateur, toujours chiffrées : voir src/core/sync.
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

export type SyncStatus = 'off' | 'starting' | 'linked' | 'pending' | 'denied' | 'error';

export interface UIRequest {
  doc: string;
  card: Card;
  code?: string;
  /** L'appareil apparaît dans les sessions Pulse récentes de ce compte Jellyfin. */
  known: boolean | null;
}

export interface SyncState {
  status: SyncStatus;
  /** Nouvel appareil : code à comparer, nom de l'appareil qui a répondu. */
  code?: string;
  approver?: string;
  requests: UIRequest[];
  lastSync?: number;
  hasRecovery: boolean;
  /** Le bandeau « Récupère ton profil » a été fermé (jusqu'au prochain lancement). */
  bannerClosed: boolean;
}

let state: SyncState = { status: 'off', requests: [], hasRecovery: false, bannerClosed: false };
const subs = new Set<() => void>();
function set(patch: Partial<SyncState>) {
  const before = state.status;
  state = { ...state, ...patch };
  subs.forEach((s) => s());
  if (state.status !== before) void updateWatch();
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
  device: 'sync.device',
  link: 'sync.link',
  pending: 'sync.pending',
  nonces: 'sync.nonces',
  seeded: 'sync.seeded',
  notify: 'sync.notify',
} as const;

interface Link {
  profileId: string;
  key: string;
}

interface PendingMem {
  nonce: string;
  pin?: Pin;
}

/* ------------------------------------------------------------------ Android : notification en arrière-plan */

/** Option « Prévenir quand un appareil demande à rejoindre » (activée par défaut, si Android l'autorise). */
export function syncNotifyEnabled() {
  return vaultReady() && vaultGet<boolean>(V.notify) !== false;
}

async function updateWatch() {
  if (state.status === 'linked' && me && syncNotifyEnabled() && (await canNotify())) {
    await configureWatch(true, await docOf(me.deviceId));
  } else if (state.status !== 'starting' && state.status !== 'error') {
    await configureWatch(false);
  }
}

/** Renvoie l'état effectif : activée et autorisée par Android. */
export async function setSyncNotify(on: boolean): Promise<boolean> {
  await vaultSet(V.notify, on);
  const granted = on ? await requestNotify() : false;
  await updateWatch();
  return on && granted;
}

export async function syncNotifyActive() {
  return syncNotifyEnabled() && (await canNotify());
}

export function syncEnabled() {
  return vaultGet<boolean>(V.enabled) !== false;
}

function link(): { profileId: string; key: Uint8Array<ArrayBuffer> } | null {
  const l = vaultGet<Link>(V.link);
  if (!l || typeof l.profileId !== 'string' || typeof l.key !== 'string') return null;
  try {
    return { profileId: l.profileId, key: unb64(l.key) };
  } catch {
    return null;
  }
}

function setLink(profileId: string, key: Uint8Array<ArrayBuffer>) {
  vaultSet(V.link, { profileId, key: b64(key) });
  vaultRemove(V.pending);
}

function dropLink() {
  vaultRemove(V.link);
  vaultRemove(V.pending);
  vaultRemove(V.nonces);
}

/* ------------------------------------------------------------------ moteur */

let client: JellyfinClient | null = null;
let store: PrefsStore | null = null;
let me: Me | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let dirty = true;
let lastPull = 0;
let lastPush = 0;
let failures = 0;
const known = new Map<string, boolean>();
let unsubs: (() => void)[] = [];

async function deviceKeys(): Promise<DeviceKeys> {
  const k = vaultGet<DeviceKeys>(V.device);
  if (k?.publicJwk && k.privateJwk) return k;
  const fresh = await generateDeviceKeys();
  vaultSet(V.device, fresh);
  return fresh;
}

/** Démarre (ou redémarre) la synchronisation pour ce compte. */
export async function startSync(c: JellyfinClient, accountKey: string) {
  stopSync();
  if (!vaultReady()) return;
  client = c;
  store = new JellyfinPrefs(c);
  if (vaultGet<string>(V.account) !== accountKey) {
    // Autre compte ou autre serveur : on repart de zéro (le registre local, lui, est conservé).
    dropLink();
    vaultRemove(V.seeded);
    vaultSet(V.account, accountKey);
  }
  me = { deviceId: c.session.deviceId, keys: await deviceKeys(), info: await deviceInfo() };
  unsubs = [
    onLedgerChange(() => markDirty()),
    onJournalChange(() => markDirty()),
    () => document.removeEventListener('visibilitychange', onVisible),
  ];
  document.addEventListener('visibilitychange', onVisible);
  set({ status: syncEnabled() ? 'starting' : 'off', requests: [] });
  schedule(0);
}

export function stopSync() {
  clearTimeout(timer);
  timer = undefined;
  unsubs.forEach((u) => u());
  unsubs = [];
  client = null;
  store = null;
  me = null;
  set({ status: 'off', requests: [], code: undefined, approver: undefined });
}

function onVisible() {
  if (document.visibilityState === 'visible') schedule(0);
}

function markDirty() {
  dirty = true;
  if (state.status === 'linked') schedule(8_000, true);
}

function schedule(ms: number, onlyIfLater = false) {
  if (!store) return;
  if (onlyIfLater && timer) return;
  clearTimeout(timer);
  timer = setTimeout(() => void tick(), ms);
}

function nextDelay() {
  const visible = document.visibilityState === 'visible';
  // Une demande est en cours (des deux côtés) : on vérifie souvent, le temps que l'utilisateur compare le code.
  const busy = state.status === 'pending' || state.requests.length > 0;
  const base = busy ? (visible ? 3_000 : 60_000) : state.status === 'linked' ? (visible ? 20_000 : 120_000) : 60_000;
  return Math.min(base * 2 ** Math.min(failures, 4), 10 * 60_000);
}

async function tick() {
  timer = undefined;
  if (!store || !me || running) return;
  if (!syncEnabled()) {
    set({ status: 'off' });
    return;
  }
  running = true;
  try {
    const l = link();
    if (l) await linkedTick(l);
    else await pendingTick();
    failures = 0;
  } catch (e) {
    failures++;
    console.warn('sync', e);
    if (state.status === 'starting') set({ status: 'error' });
  } finally {
    running = false;
    if (store) schedule(nextDelay(), true);
  }
}

async function pendingTick() {
  const s = store!;
  const m = me!;
  let mem = vaultGet<PendingMem>(V.pending);
  if (!mem?.nonce) {
    const idx = await readIndex(s);
    if (!idx.profile || !Object.values(idx.devices).some((d) => d.s === 'ok')) {
      // Aucun profil sur ce compte : cet appareil le crée, sans rien demander.
      const { profileId, key } = await createProfile(s, m);
      setLink(profileId, key);
      seed();
      set({ status: 'linked', code: undefined, approver: undefined });
      await syncData({ profileId, key }, true);
      return;
    }
    mem = { nonce: await announce(s, m) };
    vaultSet(V.pending, mem);
  }
  const res = await checkPending(s, m, mem.nonce, mem.pin);
  switch (res.state) {
    case 'waiting':
      set({ status: 'pending', code: undefined, approver: undefined });
      break;
    case 'code':
      if (!mem.pin) vaultSet(V.pending, { ...mem, pin: res.pin });
      set({ status: 'pending', code: res.code, approver: res.pin.card.name });
      break;
    case 'approved':
      setLink(res.profileId, res.key);
      seed();
      set({ status: 'linked', code: undefined, approver: undefined });
      await syncData({ profileId: res.profileId, key: res.key }, true);
      break;
    case 'denied':
      vaultRemove(V.pending);
      set({ status: 'denied', code: undefined });
      break;
    case 'gone':
      // Demande disparue (profil recréé, demande retirée) : on la refait.
      vaultRemove(V.pending);
      set({ status: 'pending', code: undefined });
      break;
  }
}

async function linkedTick(l: { profileId: string; key: Uint8Array<ArrayBuffer> }) {
  const s = store!;
  const m = me!;
  const idx = await readIndex(s);
  const mine = idx.devices[await docOf(m.deviceId)];
  if (idx.profile !== l.profileId || mine?.s !== 'ok') {
    // Profil recréé ailleurs ou appareil retiré : il faut une nouvelle approbation (données locales gardées).
    dropLink();
    set({ status: 'pending', requests: [] });
    return;
  }
  set({ hasRecovery: !!idx.recovery });
  const nonces = vaultGet<Record<string, string>>(V.nonces) ?? {};
  const reqs = await scanRequests(s, m, nonces);
  vaultSet(V.nonces, nonces);
  set({ status: 'linked', requests: await withKnown(reqs) });
  await syncData(l, false);
}

async function syncData(l: { profileId: string; key: Uint8Array<ArrayBuffer> }, force: boolean) {
  const s = store!;
  const m = me!;
  const now = Date.now();
  if (force || now - lastPull > 60_000) {
    const payloads = await pull(s, m, l.key, l.profileId);
    for (const { deviceId, payload } of payloads) {
      applyPayload(payload);
      await setRemoteJournal(deviceId, payload.journal);
    }
    lastPull = now;
  }
  if (force || (dirty && now - lastPush > 5_000) || now - lastPush > 30 * 60_000) {
    dirty = false;
    const payload: Payload = { v: 1, at: now, ledger: readLedger(), journal: await exportJournal() };
    await push(s, m, l.key, l.profileId, payload);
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

async function withKnown(reqs: Request[]): Promise<UIRequest[]> {
  const ids = reqs.map((r) => r.card.id).filter((id) => !known.has(id));
  if (ids.length && client) {
    try {
      const sessions = await client.get<{ DeviceId?: string; Client?: string }[]>('/Sessions', {
        activeWithinSeconds: 7 * 86400,
      });
      const seen = new Set(
        (Array.isArray(sessions) ? sessions : []).filter((x) => x.Client === 'Pulse').map((x) => x.DeviceId),
      );
      for (const id of ids) known.set(id, seen.has(id));
    } catch {
      /* vérification impossible : affichée comme inconnue */
    }
  }
  return reqs.map((r) => ({ ...r, known: known.has(r.card.id) ? known.get(r.card.id)! : null }));
}

/* ------------------------------------------------------------------ actions de l'interface */

export async function approveRequest(doc: string) {
  const l = link();
  const req = state.requests.find((r) => r.doc === doc);
  if (!l || !req?.code || !store || !me) return;
  await approve(store, me, l.key, l.profileId, req);
  set({ requests: state.requests.filter((r) => r.doc !== doc) });
  dirty = true;
  schedule(500);
}

export async function denyRequest(doc: string) {
  if (!store || !me) return;
  await deny(store, me, { doc });
  set({ requests: state.requests.filter((r) => r.doc !== doc) });
}

export function closeBanner() {
  set({ bannerClosed: true });
}

/** Réessaie après un refus. */
export function retryPending() {
  vaultRemove(V.pending);
  set({ status: 'pending', code: undefined });
  schedule(0);
}

export async function setSyncEnabled(on: boolean) {
  vaultSet(V.enabled, on);
  if (on) {
    set({ status: 'starting' });
    schedule(0);
    return;
  }
  // Désactivation : cet appareil quitte la synchronisation (ses données sur le serveur sont retirées).
  if (store && me) {
    try {
      const doc = await docOf(me.deviceId);
      await removeDevice(store, me, doc);
      await store.write(doc, {});
    } catch {
      /* hors ligne : l'appareil restera listé, sans données à jour */
    }
  }
  dropLink();
  set({ status: 'off', requests: [], code: undefined });
}

export async function devices() {
  if (!store || !me) return [];
  const myDoc = await docOf(me.deviceId);
  return (await listDevices(store)).map((d) => ({ ...d, me: d.doc === myDoc }));
}

export async function removeOtherDevice(doc: string) {
  if (!store || !me) return;
  await removeDevice(store, me, doc);
}

/** Crée (ou remplace) le code de secours ; renvoie le code à afficher une seule fois. */
export async function createRecoveryCode(): Promise<string> {
  const l = link();
  if (!l || !store) throw new Error('non synchronisé');
  const code = newRecoveryCode();
  await setRecovery(store, l.key, l.profileId, code);
  set({ hasRecovery: true });
  return code;
}

export async function deleteRecoveryCode() {
  const l = link();
  if (!l || !store) return;
  await setRecovery(store, l.key, l.profileId, null);
  set({ hasRecovery: false });
}

export async function joinWithCode(code: string) {
  if (!store || !me) throw new Error('hors ligne');
  const { key, profileId } = await joinWithRecovery(store, me, code);
  setLink(profileId, key);
  seed();
  set({ status: 'linked', code: undefined });
  await syncData({ profileId, key }, true);
}

/** Recrée un profil vide (clé neuve) : les autres appareils devront être approuvés de nouveau. */
export async function recreateProfile() {
  if (!store || !me) throw new Error('hors ligne');
  const { profileId, key } = await createProfile(store, me);
  vaultRemove(V.nonces);
  setLink(profileId, key);
  set({ status: 'linked', requests: [], hasRecovery: false });
  await syncData({ profileId, key }, true);
}

/* ------------------------------------------------------------------ télécommande */

let remoteCache: { profileId: string; key: CryptoKey; raw: string } | null = null;

/**
 * Ce qu'il faut à la télécommande : la clé dérivée du profil (jamais la clé du profil),
 * l'identifiant et le nom de cet appareil. `null` tant que cet appareil n'est pas dans le profil.
 */
export async function remoteContext(): Promise<{
  profileId: string;
  key: CryptoKey;
  deviceId: string;
  name: string;
} | null> {
  const l = link();
  if (!l || !me || state.status !== 'linked') return null;
  const raw = b64(l.key);
  if (!remoteCache || remoteCache.profileId !== l.profileId || remoteCache.raw !== raw) {
    remoteCache = { profileId: l.profileId, key: await remoteKey(l.key, l.profileId), raw };
  }
  return { profileId: l.profileId, key: remoteCache.key, deviceId: me.deviceId, name: me.info.name };
}

/** Identifiants Jellyfin des autres appareils approuvés du profil, avec leur fiche. */
export async function approvedDevices() {
  if (!store || !me || state.status !== 'linked') return [];
  const myId = me.deviceId;
  return (await listDevices(store)).filter((d) => d.s === 'ok' && d.id !== myId && d.card);
}
