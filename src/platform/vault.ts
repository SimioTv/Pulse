import { SecureStore } from './secureStore';

/**
 * Coffre chiffré pour les données qui en disent long sur l'utilisateur (adresse du serveur, file de
 * lecture, bibliothèque hors ligne, pages ouvertes, épingles, journal d'écoute…).
 *
 * - Une clé aléatoire de 64 octets (32 pour AES-256-GCM, 32 pour HMAC-SHA-256) est créée au premier
 *   lancement et rangée dans le coffre natif (SecureStore, lui-même chiffré par l'Android Keystore).
 * - Chaque valeur est chiffrée en AES-GCM (IV aléatoire de 12 octets) et rangée dans localStorage sous
 *   un nom dérivé par HMAC : ni le contenu ni le nom ne révèlent quoi que ce soit.
 * - Les valeurs sont déchiffrées une fois au démarrage dans une copie en mémoire : la lecture reste
 *   synchrone pour le reste de l'app ; l'écriture chiffrée se fait juste après, en arrière-plan.
 * - Les anciennes valeurs en clair (versions ≤ 0.7) sont migrées puis effacées au premier lancement.
 *
 * Les réglages purs (thème, qualité, langue…) ne passent pas par ici : ils ne disent rien de
 * l'utilisateur et doivent être lus instantanément au démarrage.
 */

const STORAGE_PREFIX = 'pulse.sec.';
const KEY_NAME = 'vault.key.v1';
const FORMAT = 1;

let aesKey: CryptoKey | null = null;
let macKey: CryptoKey | null = null;
let opened = false;
const mirror = new Map<string, unknown>();
const slots = new Map<string, string>();
const dirty = new Set<string>();
let flushing: Promise<void> | null = null;
let flushAgain = false;
let writeError: ((name: string) => void) | null = null;

/** Prévenu quand une valeur n'a pas pu être écrite (stockage plein). */
export function onVaultWriteError(fn: (name: string) => void) {
  writeError = fn;
}

/* ------------------------------------------------------------ outils */

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Nom de stockage d'une entrée : HMAC du nom, pour ne rien révéler (pas même l'hôte ou le compte). */
async function slotOf(name: string): Promise<string> {
  const known = slots.get(name);
  if (known) return known;
  if (!macKey) throw new Error('coffre fermé');
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', macKey, encoder.encode(name)));
  const slot = STORAGE_PREFIX + toB64(mac.slice(0, 18)).replace(/\+/g, '-').replace(/\//g, '_');
  slots.set(name, slot);
  return slot;
}

/** Chiffre des octets : renvoie IV (12 octets) suivi du texte chiffré et de son étiquette. */
export async function sealBytes(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (!aesKey) throw new Error('coffre fermé');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, data));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return out;
}

/** Déchiffre ce que sealBytes a produit ; échoue si les données ont été modifiées. */
export async function openBytes(sealed: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (!aesKey) throw new Error('coffre fermé');
  if (sealed.length < 12 + 16) throw new Error('format');
  const iv = sealed.slice(0, 12);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, sealed.slice(12)));
}

/** Identifiant opaque (HMAC) pour indexer une donnée sans révéler la clé d'origine (ex. IndexedDB). */
export async function opaqueId(value: string): Promise<string> {
  if (!macKey) throw new Error('coffre fermé');
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', macKey, encoder.encode('id:' + value)));
  return toB64(mac.slice(0, 18)).replace(/\+/g, '-').replace(/\//g, '_');
}

export function vaultReady() {
  return aesKey !== null;
}

/* ------------------------------------------------------------ ouverture */

async function loadKeys() {
  let raw = (await SecureStore.get({ key: KEY_NAME })).value;
  let bytes = raw ? fromB64(raw) : null;
  if (!bytes || bytes.length !== 64) {
    bytes = crypto.getRandomValues(new Uint8Array(64));
    raw = toB64(bytes);
    await SecureStore.set({ key: KEY_NAME, value: raw });
  }
  aesKey = await crypto.subtle.importKey('raw', bytes.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  macKey = await crypto.subtle.importKey('raw', bytes.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  bytes.fill(0);
}

/** Anciennes clés en clair : nom exact, ou préfixe (le reste du nom est repris). */
export interface Legacy {
  exact?: Record<string, string>;
  prefixes?: Record<string, string>;
}

/**
 * À appeler une fois, avant d'afficher l'app. Si le coffre natif est indisponible, l'app fonctionne
 * quand même, mais rien de personnel n'est écrit sur le téléphone (et rien n'est effacé).
 */
export async function openVault(legacy: Legacy = {}) {
  if (opened) return;
  opened = true;
  try {
    await loadKeys();
  } catch (e) {
    aesKey = macKey = null;
    console.warn('Coffre indisponible : données personnelles gardées en mémoire seulement', e);
  }

  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) keys.push(k);
    }
  } catch {
    return;
  }

  // 1. Entrées chiffrées.
  if (aesKey) {
    for (const k of keys) {
      if (!k.startsWith(STORAGE_PREFIX)) continue;
      try {
        const plain = await openBytes(fromB64(localStorage.getItem(k) ?? ''));
        const entry = JSON.parse(decoder.decode(plain)) as { f: number; n: string; v: unknown };
        if (entry.f !== FORMAT || typeof entry.n !== 'string') throw new Error('format');
        mirror.set(entry.n, entry.v);
        slots.set(entry.n, k);
      } catch {
        // Illisible avec la clé actuelle (clé perdue, donnée modifiée) : on l'efface.
        localStorage.removeItem(k);
      }
    }
  }

  // 2. Migration des valeurs en clair des versions précédentes.
  const migrate = (name: string, storageKey: string) => {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return;
    if (!mirror.has(name)) {
      try {
        mirror.set(name, JSON.parse(raw));
      } catch {
        mirror.set(name, raw);
      }
    }
    if (aesKey) {
      dirty.add(name);
      localStorage.removeItem(storageKey);
    }
  };
  for (const [name, storageKey] of Object.entries(legacy.exact ?? {})) migrate(name, storageKey);
  for (const [namePrefix, storagePrefix] of Object.entries(legacy.prefixes ?? {})) {
    for (const k of keys) if (k.startsWith(storagePrefix)) migrate(namePrefix + k.slice(storagePrefix.length), k);
  }
  await flush();
}

/* ------------------------------------------------------------ lecture / écriture */

export function vaultGet<T>(name: string): T | undefined {
  return mirror.get(name) as T | undefined;
}

export function vaultSet(name: string, value: unknown) {
  mirror.set(name, value);
  schedule(name);
}

export function vaultRemove(name: string) {
  mirror.delete(name);
  schedule(name);
}

/** Noms des entrées qui commencent par ce préfixe. */
export function vaultNames(prefix: string): string[] {
  return [...mirror.keys()].filter((n) => n.startsWith(prefix));
}

function schedule(name: string) {
  if (!aesKey) return;
  dirty.add(name);
  if (flushing) flushAgain = true;
  else void flush();
}

/** Écrit (chiffrées) les entrées modifiées. Sûr à appeler plusieurs fois. */
export async function flush(): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  flushing = (async () => {
    do {
      flushAgain = false;
      // Laisse les écritures rapprochées se regrouper en une seule.
      await Promise.resolve();
      const names = [...dirty];
      dirty.clear();
      for (const name of names) {
        try {
          const slot = await slotOf(name);
          if (!mirror.has(name)) {
            localStorage.removeItem(slot);
            continue;
          }
          const plain = encoder.encode(JSON.stringify({ f: FORMAT, n: name, v: mirror.get(name) }));
          localStorage.setItem(slot, toB64(await sealBytes(plain)));
        } catch (e) {
          // Stockage plein ou coffre indisponible : la valeur reste en mémoire.
          console.warn('Écriture chiffrée impossible', e);
          writeError?.(name);
        }
      }
    } while (flushAgain || dirty.size);
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}
