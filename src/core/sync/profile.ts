/**
 * Profil Pulse partagé par les appareils d'un même compte Jellyfin (depuis la 0.9.3).
 *
 * Stocké dans les préférences Jellyfin du compte, sans chiffrement de bout en bout (choix assumé, comme
 * Spotify ou Deezer) : lisible avec le jeton du compte et par l'administrateur du serveur, protégé en transit
 * par HTTPS. Plus d'autorisation d'appareil à appareil : un appareil connecté au compte rejoint le profil.
 *
 * Documents :
 *  - « pulse-profile » : identifiant du profil, clé de la télécommande, liste des appareils (nom, système, date) ;
 *  - un document par appareil, que seul cet appareil écrit : ses données (registre et écoutes),
 *    compressées puis découpées en morceaux.
 */
import { b64, gunzip, gzip, randomBytes, unb64 } from './crypto';
import { chunk, sanitizePayload, type Payload } from './merge';
import type { PrefsStore } from './protocol';

export const PROFILE_DOC = 'pulse-profile';
const CHUNK = 4000;
const MAX_CHUNKS = 400;
const MAX_DEVICES = 50;

const enc = new TextEncoder();
const dec = new TextDecoder();

export interface DeviceEntry {
  /** Identifiant d'appareil Jellyfin. */
  id: string;
  name: string;
  os: string;
  app: string;
  at: number;
}

export interface Profile {
  id: string;
  /** Clé de la télécommande (32 octets, base64). */
  remote: string;
  /** Document → appareil. */
  devices: Record<string, DeviceEntry>;
}

/** Nom du document d'un appareil : dérivé de son identifiant (caractères sûrs, longueur fixe). */
export async function profileDocOf(deviceId: string): Promise<string> {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', enc.encode(`pulse-profile|${deviceId}`)));
  return `pulse-p-${b64(h).slice(0, 22)}`;
}

function clip(s: unknown, n: number) {
  return typeof s === 'string' ? s.slice(0, n) : '';
}

function parseDevices(raw: string | undefined): Record<string, DeviceEntry> {
  const out: Record<string, DeviceEntry> = {};
  if (!raw) return out;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [doc, e] of Object.entries(v as Record<string, DeviceEntry>).slice(0, MAX_DEVICES)) {
    if (!/^pulse-p-[A-Za-z0-9_-]{22}$/.test(doc) || !e || typeof e.id !== 'string') continue;
    out[doc] = {
      id: clip(e.id, 128),
      name: clip(e.name, 64),
      os: clip(e.os, 64),
      app: clip(e.app, 32),
      at: typeof e.at === 'number' ? e.at : 0,
    };
  }
  return out;
}

function validKey(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  try {
    return unb64(s).length === 32;
  } catch {
    return false;
  }
}

export async function readProfile(store: PrefsStore): Promise<Profile | null> {
  const p = await store.read(PROFILE_DOC);
  if (typeof p.id !== 'string' || !validKey(p.remote)) return null;
  return { id: clip(p.id, 64), remote: p.remote, devices: parseDevices(p.devices) };
}

/**
 * Inscrit (ou met à jour) cet appareil dans le profil, en créant le profil s'il n'existe pas.
 * Lecture-modification-écriture vérifiée par relecture : deux appareils qui écrivent en même temps
 * ne s'effacent pas.
 */
export async function joinProfile(store: PrefsStore, doc: string, me: DeviceEntry): Promise<Profile> {
  for (let i = 0; i < 4; i++) {
    const cur = (await readProfile(store)) ?? { id: b64(randomBytes(12)), remote: b64(randomBytes(32)), devices: {} };
    const prev = cur.devices[doc];
    const fresh = !prev || prev.name !== me.name || prev.app !== me.app || Date.now() - prev.at > 6 * 3600_000;
    if (!fresh) return cur;
    cur.devices[doc] = me;
    await store.write(PROFILE_DOC, { id: cur.id, remote: cur.remote, devices: JSON.stringify(cur.devices) });
    const check = await readProfile(store);
    if (check && check.id === cur.id && check.devices[doc]?.at === me.at) return check;
  }
  throw new Error('profil occupé');
}

export async function forgetDevice(store: PrefsStore, doc: string): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const cur = await readProfile(store);
    if (!cur || !cur.devices[doc]) return;
    delete cur.devices[doc];
    await store.write(PROFILE_DOC, { id: cur.id, remote: cur.remote, devices: JSON.stringify(cur.devices) });
    const check = await readProfile(store);
    if (check && !check.devices[doc]) break;
  }
  await store.write(doc, {});
}

/* ------------------------------------------------------------------ données */

export async function publish(store: PrefsStore, doc: string, payload: Payload): Promise<void> {
  const packed = b64(await gzip(enc.encode(JSON.stringify(payload))));
  const parts = chunk(packed, CHUNK);
  if (parts.length > MAX_CHUNKS) throw new Error('profil trop volumineux');
  const prefs: Record<string, string> = { n: String(parts.length), at: String(payload.at) };
  parts.forEach((c, i) => (prefs[`c${i}`] = c));
  await store.write(doc, prefs);
}

/** Données des autres appareils du profil (filtrées), avec la date de publication pour éviter de relire. */
export async function collect(
  store: PrefsStore,
  profile: Profile,
  myDoc: string,
  seen: Record<string, number>,
): Promise<{ deviceId: string; doc: string; at: number; payload: Payload }[]> {
  const out: { deviceId: string; doc: string; at: number; payload: Payload }[] = [];
  for (const [doc, dev] of Object.entries(profile.devices)) {
    if (doc === myDoc) continue;
    try {
      const raw = await store.read(doc);
      const at = Number(raw.at);
      const n = Number(raw.n);
      if (!Number.isInteger(n) || n < 1 || n > MAX_CHUNKS) continue;
      if (Number.isFinite(at) && seen[doc] === at) continue;
      let packed = '';
      for (let i = 0; i < n; i++) packed += raw[`c${i}`] ?? '';
      const payload = sanitizePayload(JSON.parse(dec.decode(await gunzip(unb64(packed)))));
      if (payload) out.push({ deviceId: dev.id, doc, at, payload });
    } catch {
      /* document illisible ou incomplet : ignoré jusqu'à la prochaine publication */
    }
  }
  return out;
}
