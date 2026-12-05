/**
 * Échange entre appareils, au-dessus d'un simple stockage clé/valeur sur le serveur (préférences Jellyfin).
 *
 * Documents :
 *  - l'index commun « pulse-sync » : profil courant, liste des appareils (approuvés ou en attente),
 *    code de secours éventuel (chiffré) ;
 *  - un document par appareil, que seul cet appareil écrit : sa fiche (clé publique, nom), ses réponses
 *    aux demandes d'autres appareils, la clé du profil chiffrée pour chaque appareil qu'il a approuvé,
 *    et ses données chiffrées (découpées en morceaux).
 * Le serveur ne voit jamais la clé du profil ni les données en clair.
 */
import {
  b64,
  commitment,
  decryptPayload,
  encryptPayload,
  isPublicKey,
  newNonce,
  newProfileKey,
  openWithRecovery,
  pairingCode,
  randomBytes,
  sealWithRecovery,
  unwrapProfileKey,
  wrapProfileKey,
  type DeviceKeys,
  type PublicKeyJwk,
  type RecoveryBox,
  type Sealed,
} from './crypto';
import { chunk, sanitizePayload, type Payload } from './merge';

export interface PrefsStore {
  read(doc: string): Promise<Record<string, string>>;
  write(doc: string, prefs: Record<string, string>): Promise<void>;
}

export interface DeviceInfo {
  name: string;
  os: string;
  app: string;
}

export interface Me {
  deviceId: string;
  keys: DeviceKeys;
  info: DeviceInfo;
}

export interface Card extends DeviceInfo {
  id: string;
  pub: PublicKeyJwk;
  at: number;
  commit?: string;
  nonce?: string;
}

export interface IndexEntry {
  id: string;
  s: 'ok' | 'pending';
  at: number;
}

export interface SyncIndex {
  profile?: string;
  devices: Record<string, IndexEntry>;
  recovery?: RecoveryBox;
}

export const INDEX_DOC = 'pulse-sync';
const CHUNK = 4000;
const MAX_CHUNKS = 400;

const enc = new TextEncoder();

/** Nom du document d'un appareil : dérivé de son identifiant (caractères sûrs, longueur fixe). */
export async function docOf(deviceId: string): Promise<string> {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', enc.encode(`pulse-device|${deviceId}`)));
  return `pulse-sync-${b64(h).slice(0, 22)}`;
}

function parse<T>(s: string | undefined): T | undefined {
  if (!s) return undefined;
  try {
    return JSON.parse(s) as T;
  } catch {
    return undefined;
  }
}

function clip(s: unknown, n: number) {
  return typeof s === 'string' ? s.slice(0, n) : '';
}

function cardOf(raw: Record<string, string>): Card | undefined {
  const c = parse<Card>(raw.info);
  if (!c || typeof c.id !== 'string' || !isPublicKey(c.pub)) return undefined;
  return {
    id: clip(c.id, 128),
    pub: { kty: 'EC', crv: 'P-256', x: c.pub.x, y: c.pub.y },
    name: clip(c.name, 64),
    os: clip(c.os, 64),
    app: clip(c.app, 32),
    at: typeof c.at === 'number' ? c.at : 0,
    commit: typeof c.commit === 'string' ? c.commit : undefined,
    nonce: typeof c.nonce === 'string' ? c.nonce : undefined,
  };
}

/* ------------------------------------------------------------------ index */

export async function readIndex(store: PrefsStore): Promise<SyncIndex> {
  const raw = await store.read(INDEX_DOC);
  const devices: Record<string, IndexEntry> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!k.startsWith('d.')) continue;
    const e = parse<IndexEntry>(v);
    if (e && typeof e.id === 'string' && (e.s === 'ok' || e.s === 'pending')) {
      devices[k.slice(2)] = { id: e.id, s: e.s, at: typeof e.at === 'number' ? e.at : 0 };
    }
  }
  return { profile: raw.profile || undefined, devices, recovery: parse<RecoveryBox>(raw.recovery) };
}

function indexToPrefs(idx: SyncIndex): Record<string, string> {
  const out: Record<string, string> = { v: '1' };
  if (idx.profile) out.profile = idx.profile;
  if (idx.recovery) out.recovery = JSON.stringify(idx.recovery);
  for (const [doc, e] of Object.entries(idx.devices)) out[`d.${doc}`] = JSON.stringify(e);
  return out;
}

/**
 * Lecture-modification-écriture de l'index, vérifiée par une relecture : si un autre appareil
 * a écrit en même temps, on recommence (au plus 4 fois).
 */
export async function updateIndex(
  store: PrefsStore,
  mutate: (idx: SyncIndex) => void,
  check: (idx: SyncIndex) => boolean,
): Promise<SyncIndex> {
  for (let i = 0; i < 4; i++) {
    const idx = await readIndex(store);
    mutate(idx);
    await store.write(INDEX_DOC, indexToPrefs(idx));
    const again = await readIndex(store);
    if (check(again)) return again;
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 400));
  }
  throw new Error('index occupé');
}

/* ------------------------------------------------------------------ document de cet appareil */

export async function readDoc(store: PrefsStore, doc: string) {
  return store.read(doc);
}

/** Modifie le document de cet appareil (seul écrivain : pas de conflit possible). */
export async function updateMyDoc(store: PrefsStore, me: Me, mutate: (prefs: Record<string, string>) => void) {
  const doc = await docOf(me.deviceId);
  const prefs = { ...(await store.read(doc)) };
  mutate(prefs);
  await store.write(doc, prefs);
}

function myCard(me: Me, extra: Partial<Card> = {}): string {
  const card: Card = { id: me.deviceId, pub: me.keys.publicJwk, ...me.info, at: Date.now(), ...extra };
  return JSON.stringify(card);
}

/* ------------------------------------------------------------------ premier appareil */

export async function createProfile(
  store: PrefsStore,
  me: Me,
): Promise<{ profileId: string; key: Uint8Array<ArrayBuffer> }> {
  const profileId = b64(randomBytes(16));
  const key = newProfileKey();
  const myDoc = await docOf(me.deviceId);
  await updateMyDoc(store, me, (p) => {
    for (const k of Object.keys(p)) delete p[k];
    p.info = myCard(me);
  });
  await updateIndex(
    store,
    (idx) => {
      idx.profile = profileId;
      idx.recovery = undefined;
      idx.devices = { [myDoc]: { id: me.deviceId, s: 'ok', at: Date.now() } };
    },
    (idx) => idx.profile === profileId && idx.devices[myDoc]?.s === 'ok',
  );
  return { profileId, key };
}

/* ------------------------------------------------------------------ nouvel appareil */

/** Annonce cet appareil comme « en attente » et s'engage sur sa clé. Renvoie l'aléa à garder secret. */
export async function announce(store: PrefsStore, me: Me): Promise<string> {
  const nonce = newNonce();
  const commit = await commitment(me.keys.publicJwk, nonce);
  const myDoc = await docOf(me.deviceId);
  await updateMyDoc(store, me, (p) => {
    for (const k of Object.keys(p)) delete p[k];
    p.info = myCard(me, { commit });
  });
  await updateIndex(
    store,
    (idx) => {
      idx.devices[myDoc] = { id: me.deviceId, s: 'pending', at: Date.now() };
    },
    (idx) => !!idx.devices[myDoc],
  );
  return nonce;
}

/** Approbateur et aléa figés au moment où cet appareil révèle le sien : ils ne peuvent plus changer. */
export interface Pin {
  card: Card;
  nonce: string;
}

export type PendingState =
  | { state: 'waiting' }
  | { state: 'code'; code: string; pin: Pin }
  | { state: 'approved'; key: Uint8Array<ArrayBuffer>; profileId: string; pin: Pin }
  | { state: 'denied' }
  | { state: 'gone' };

/**
 * Où en est la demande de cet appareil ? Dès qu'un appareil approuvé a répondu, on fige sa clé et son aléa,
 * on révèle le nôtre et on affiche le code ; quand il a autorisé, on récupère la clé du profil.
 * `pinned` : approbateur figé lors d'un appel précédent. Une réponse modifiée ensuite est ignorée
 * (sinon un serveur malveillant pourrait chercher une réponse donnant le même code).
 */
export async function checkPending(store: PrefsStore, me: Me, nonce: string, pinned?: Pin): Promise<PendingState> {
  const idx = await readIndex(store);
  const myDoc = await docOf(me.deviceId);
  if (!idx.devices[myDoc]) return { state: 'gone' };
  if (!idx.profile) return { state: 'gone' };
  for (const [doc, e] of Object.entries(idx.devices)) {
    if (e.s !== 'ok' || doc === myDoc) continue;
    const raw = await store.read(doc);
    if (raw[`x.${myDoc}`]) return { state: 'denied' };
    const resp = parse<{ nonce: string }>(raw[`r.${myDoc}`]);
    if (!resp || typeof resp.nonce !== 'string') continue;
    const card = cardOf(raw);
    if (!card || card.id !== e.id) continue;
    if (
      pinned &&
      (pinned.card.id !== card.id ||
        pinned.card.pub.x !== card.pub.x ||
        pinned.card.pub.y !== card.pub.y ||
        pinned.nonce !== resp.nonce)
    ) {
      continue;
    }
    const pin: Pin = pinned ?? { card, nonce: resp.nonce };
    // Révèle notre aléa (une seule fois) : l'approbateur peut alors calculer le même code.
    const mine = cardOf(await store.read(myDoc));
    if (!mine?.nonce) {
      const commit = await commitment(me.keys.publicJwk, nonce);
      await updateMyDoc(store, me, (p) => {
        p.info = myCard(me, { commit, nonce });
      });
    }
    const code = await pairingCode(me.keys.publicJwk, pin.card.pub, pin.nonce, nonce);
    const wrapped = parse<Sealed>(raw[`w.${myDoc}`]);
    if (wrapped) {
      const key = await unwrapProfileKey(wrapped, me.keys.privateJwk, pin.card.pub, idx.profile, me.deviceId);
      return { state: 'approved', key, profileId: idx.profile, pin };
    }
    return { state: 'code', code, pin };
  }
  return { state: 'waiting' };
}

/* ------------------------------------------------------------------ appareil déjà approuvé */

export interface Request {
  doc: string;
  card: Card;
  /** Code à comparer ; absent tant que le nouvel appareil n'a pas révélé son aléa. */
  code?: string;
}

/**
 * Demandes en attente. Pour chacune, répond par un aléa (une seule fois), puis calcule le code
 * dès que le nouvel appareil a révélé le sien et que son engagement est vérifié.
 * `nonces` : aléas déjà envoyés par cet appareil (gardés localement).
 */
export async function scanRequests(store: PrefsStore, me: Me, nonces: Record<string, string>): Promise<Request[]> {
  const idx = await readIndex(store);
  const myDoc = await docOf(me.deviceId);
  if (idx.devices[myDoc]?.s !== 'ok') return [];
  const out: Request[] = [];
  const mineRaw = await store.read(myDoc);
  for (const [doc, e] of Object.entries(idx.devices)) {
    if (e.s !== 'pending' || doc === myDoc) continue;
    if (mineRaw[`x.${doc}`] || mineRaw[`w.${doc}`]) continue;
    const card = cardOf(await store.read(doc));
    if (!card || card.id !== e.id || !card.commit) continue;
    let nonce = nonces[doc];
    if (!nonce || !mineRaw[`r.${doc}`]) {
      nonce = newNonce();
      nonces[doc] = nonce;
      await updateMyDoc(store, me, (p) => {
        p[`r.${doc}`] = JSON.stringify({ nonce, commit: card.commit });
      });
      out.push({ doc, card });
      continue;
    }
    // L'aléa révélé doit correspondre à l'engagement pris avant notre réponse.
    if (card.nonce && (await commitment(card.pub, card.nonce)) === card.commit) {
      const answered = parse<{ commit?: string }>(mineRaw[`r.${doc}`]);
      if (answered?.commit === card.commit) {
        out.push({ doc, card, code: await pairingCode(card.pub, me.keys.publicJwk, nonce, card.nonce) });
        continue;
      }
    }
    out.push({ doc, card });
  }
  return out;
}

export async function approve(
  store: PrefsStore,
  me: Me,
  key: Uint8Array<ArrayBuffer>,
  profileId: string,
  req: Request,
): Promise<void> {
  const wrapped = await wrapProfileKey(key, me.keys.privateJwk, req.card.pub, profileId, req.card.id);
  await updateMyDoc(store, me, (p) => {
    p[`w.${req.doc}`] = JSON.stringify(wrapped);
    delete p[`x.${req.doc}`];
  });
  await updateIndex(
    store,
    (idx) => {
      idx.devices[req.doc] = { id: req.card.id, s: 'ok', at: Date.now() };
    },
    (idx) => idx.devices[req.doc]?.s === 'ok',
  );
}

export async function deny(store: PrefsStore, me: Me, req: { doc: string }): Promise<void> {
  await updateMyDoc(store, me, (p) => {
    p[`x.${req.doc}`] = '1';
    delete p[`r.${req.doc}`];
    delete p[`w.${req.doc}`];
  });
  await updateIndex(
    store,
    (idx) => {
      delete idx.devices[req.doc];
    },
    (idx) => !idx.devices[req.doc],
  );
}

export async function removeDevice(store: PrefsStore, me: Me, doc: string): Promise<void> {
  await updateMyDoc(store, me, (p) => {
    delete p[`w.${doc}`];
    delete p[`r.${doc}`];
  });
  await updateIndex(
    store,
    (idx) => {
      delete idx.devices[doc];
    },
    (idx) => !idx.devices[doc],
  );
}

export async function listDevices(store: PrefsStore): Promise<(IndexEntry & { doc: string; card?: Card })[]> {
  const idx = await readIndex(store);
  const out: (IndexEntry & { doc: string; card?: Card })[] = [];
  for (const [doc, e] of Object.entries(idx.devices)) {
    out.push({ ...e, doc, card: cardOf(await store.read(doc)) });
  }
  return out;
}

/* ------------------------------------------------------------------ données */

export async function push(
  store: PrefsStore,
  me: Me,
  key: Uint8Array<ArrayBuffer>,
  profileId: string,
  payload: Payload,
): Promise<number> {
  const sealed = JSON.stringify(await encryptPayload(key, payload, profileId, me.deviceId));
  const parts = chunk(sealed, CHUNK);
  if (parts.length > MAX_CHUNKS) throw new Error('données trop volumineuses');
  await updateMyDoc(store, me, (p) => {
    for (const k of Object.keys(p)) if (k.startsWith('data.')) delete p[k];
    p['data.n'] = String(parts.length);
    p['data.p'] = profileId;
    parts.forEach((s, i) => (p[`data.${i}`] = s));
    if (!p.info) p.info = myCard(me);
  });
  return sealed.length;
}

/** Données des autres appareils approuvés du profil (celles qui ne se déchiffrent pas sont ignorées). */
export async function pull(
  store: PrefsStore,
  me: Me,
  key: Uint8Array<ArrayBuffer>,
  profileId: string,
): Promise<{ deviceId: string; payload: Payload }[]> {
  const idx = await readIndex(store);
  const myDoc = await docOf(me.deviceId);
  const out: { deviceId: string; payload: Payload }[] = [];
  for (const [doc, e] of Object.entries(idx.devices)) {
    if (e.s !== 'ok' || doc === myDoc) continue;
    const raw = await store.read(doc);
    if (raw['data.p'] !== profileId) continue;
    const n = Number(raw['data.n']);
    if (!Number.isInteger(n) || n < 1 || n > MAX_CHUNKS) continue;
    let s = '';
    for (let i = 0; i < n; i++) s += raw[`data.${i}`] ?? '';
    try {
      const sealed = JSON.parse(s) as Sealed;
      const payload = sanitizePayload(await decryptPayload(key, sealed, profileId, e.id));
      if (payload) out.push({ deviceId: e.id, payload });
    } catch {
      /* données d'un appareil illisibles : ignorées */
    }
  }
  return out;
}

/* ------------------------------------------------------------------ code de secours, nouveau profil */

export async function setRecovery(
  store: PrefsStore,
  key: Uint8Array<ArrayBuffer>,
  profileId: string,
  code: string | null,
): Promise<void> {
  const box = code ? await sealWithRecovery(key, code, profileId) : undefined;
  await updateIndex(
    store,
    (idx) => {
      if (idx.profile !== profileId) throw new Error('profil remplacé');
      idx.recovery = box;
    },
    (idx) => (box ? idx.recovery?.ct === box.ct : !idx.recovery),
  );
}

/** Rejoint le profil avec le code de secours (sans autre appareil). */
export async function joinWithRecovery(
  store: PrefsStore,
  me: Me,
  code: string,
): Promise<{ key: Uint8Array<ArrayBuffer>; profileId: string }> {
  const idx = await readIndex(store);
  if (!idx.profile || !idx.recovery) throw new Error('pas de code de secours');
  const key = await openWithRecovery(idx.recovery, code, idx.profile);
  const profileId = idx.profile;
  const myDoc = await docOf(me.deviceId);
  await updateMyDoc(store, me, (p) => {
    p.info = myCard(me);
  });
  await updateIndex(
    store,
    (i) => {
      if (i.profile !== profileId) throw new Error('profil remplacé');
      i.devices[myDoc] = { id: me.deviceId, s: 'ok', at: Date.now() };
    },
    (i) => i.devices[myDoc]?.s === 'ok',
  );
  return { key, profileId };
}
