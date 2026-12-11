/**
 * Chiffrement de la synchronisation entre appareils (de bout en bout : le serveur ne voit que du chiffré).
 *
 *  - Chaque appareil a une paire de clés ECDH P-256 ; la privée ne quitte jamais l'appareil (coffre chiffré).
 *  - Le profil a une clé AES-256-GCM (K). Un appareil approuvé reçoit K chiffrée pour lui par l'appareil qui
 *    l'approuve : ECDH(clé privée de l'approbateur, clé publique du nouveau) → HKDF-SHA-256 → AES-GCM.
 *    Le nouvel appareil vérifie ainsi que K vient bien de l'approbateur dont il a comparé le code.
 *  - Code de vérification à 6 chiffres : le nouvel appareil s'engage d'abord sur (clé publique, aléa N),
 *    l'approbateur répond avec son aléa A, puis N est révélé. Le code dépend des deux clés et des deux aléas :
 *    un serveur malveillant ne peut pas « chercher » une fausse clé donnant le même code.
 *  - Données : JSON compressé (gzip) puis AES-GCM avec K, lié à (profil, appareil) par les données associées.
 *  - Code de secours facultatif : K chiffrée avec une clé tirée du code (PBKDF2-SHA-256, 600 000 tours).
 */

export interface PublicKeyJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

export interface DeviceKeys {
  publicJwk: PublicKeyJwk;
  privateJwk: JsonWebKey;
}

export interface Sealed {
  iv: string;
  ct: string;
}

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

/* ------------------------------------------------------------------ base64url */

export function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('base64 invalide');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function sha256(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await subtle().digest('SHA-256', data));
}

/** Forme canonique d'une clé publique (ne dépend pas de l'ordre des champs JSON). */
function canon(pub: PublicKeyJwk): Uint8Array<ArrayBuffer> {
  return enc.encode(`P-256|${pub.x}|${pub.y}`);
}

export function isPublicKey(v: unknown): v is PublicKeyJwk {
  const k = v as PublicKeyJwk;
  return (
    !!k &&
    k.kty === 'EC' &&
    k.crv === 'P-256' &&
    typeof k.x === 'string' &&
    typeof k.y === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(k.x) &&
    /^[A-Za-z0-9_-]{43}$/.test(k.y)
  );
}

/* ------------------------------------------------------------------ clés d'appareil */

export async function generateDeviceKeys(): Promise<DeviceKeys> {
  const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = (await subtle().exportKey('jwk', pair.publicKey)) as JsonWebKey;
  const priv = (await subtle().exportKey('jwk', pair.privateKey)) as JsonWebKey;
  return { publicJwk: { kty: 'EC', crv: 'P-256', x: pub.x!, y: pub.y! }, privateJwk: priv };
}

async function sharedKey(privateJwk: JsonWebKey, peer: PublicKeyJwk, info: string): Promise<CryptoKey> {
  if (!isPublicKey(peer)) throw new Error('clé publique invalide');
  const priv = await subtle().importKey('jwk', privateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, [
    'deriveBits',
  ]);
  const pub = await subtle().importKey('jwk', { ...peer, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const bits = await subtle().deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const hk = await subtle().importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) },
    hk,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function aesKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (raw.length !== 32) throw new Error('clé de profil invalide');
  return subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(key: CryptoKey, plain: Uint8Array<ArrayBuffer>, aad: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, plain),
  );
  return { iv: b64(iv), ct: b64(ct) };
}

async function open(key: CryptoKey, s: Sealed, aad: string): Promise<Uint8Array<ArrayBuffer>> {
  if (!s || typeof s.iv !== 'string' || typeof s.ct !== 'string') throw new Error('donnée chiffrée invalide');
  return new Uint8Array(
    await subtle().decrypt({ name: 'AES-GCM', iv: unb64(s.iv), additionalData: enc.encode(aad) }, key, unb64(s.ct)),
  );
}

/* ------------------------------------------------------------------ clé du profil */

export function newProfileKey(): Uint8Array<ArrayBuffer> {
  return randomBytes(32);
}

/** K chiffrée pour `to` par l'appareil `from` (clé privée de from + clé publique de to). */
export async function wrapProfileKey(
  k: Uint8Array<ArrayBuffer>,
  fromPrivate: JsonWebKey,
  toPublic: PublicKeyJwk,
  profileId: string,
  toDeviceId: string,
): Promise<Sealed> {
  const key = await sharedKey(fromPrivate, toPublic, 'pulse-sync-wrap-v1');
  return seal(key, k, `wrap|${profileId}|${toDeviceId}`);
}

/** Inverse de wrapProfileKey, sur le nouvel appareil (sa clé privée + clé publique de l'approbateur). */
export async function unwrapProfileKey(
  wrapped: Sealed,
  myPrivate: JsonWebKey,
  fromPublic: PublicKeyJwk,
  profileId: string,
  myDeviceId: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await sharedKey(myPrivate, fromPublic, 'pulse-sync-wrap-v1');
  const k = await open(key, wrapped, `wrap|${profileId}|${myDeviceId}`);
  if (k.length !== 32) throw new Error('clé de profil invalide');
  return k;
}

/* ------------------------------------------------------------------ code de vérification */

export function newNonce(): string {
  return b64(randomBytes(16));
}

export async function commitment(pub: PublicKeyJwk, nonce: string): Promise<string> {
  return b64(await sha256(concat(enc.encode('pulse-commit-v1|'), canon(pub), enc.encode(`|${nonce}`))));
}

/** Code à 6 chiffres que l'utilisateur compare sur les deux appareils. */
export async function pairingCode(
  newPub: PublicKeyJwk,
  approverPub: PublicKeyJwk,
  approverNonce: string,
  newNonce: string,
): Promise<string> {
  const h = await sha256(
    concat(
      enc.encode('pulse-code-v1|'),
      canon(newPub),
      enc.encode('|'),
      canon(approverPub),
      enc.encode(`|${approverNonce}|${newNonce}`),
    ),
  );
  const n = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
  const s = String(n % 1_000_000).padStart(6, '0');
  return `${s.slice(0, 3)} ${s.slice(3)}`;
}

/* ------------------------------------------------------------------ données */

export async function gzip(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const cs = new CompressionStream('gzip');
  const out = new Response(new Blob([data]).stream().pipeThrough(cs));
  return new Uint8Array(await out.arrayBuffer());
}

/** Taille maximale une fois décompressé : un profil réel pèse quelques centaines de Ko. */
export const MAX_PAYLOAD = 16 * 1024 * 1024;

export async function gunzip(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_PAYLOAD) {
      await reader.cancel();
      throw new Error('payload too large');
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export async function encryptPayload(
  k: Uint8Array<ArrayBuffer>,
  payload: unknown,
  profileId: string,
  deviceId: string,
): Promise<Sealed> {
  const packed = await gzip(enc.encode(JSON.stringify(payload)));
  return seal(await aesKey(k), packed, `data|${profileId}|${deviceId}`);
}

export async function decryptPayload<T>(
  k: Uint8Array<ArrayBuffer>,
  sealed: Sealed,
  profileId: string,
  deviceId: string,
): Promise<T> {
  const packed = await open(await aesKey(k), sealed, `data|${profileId}|${deviceId}`);
  return JSON.parse(dec.decode(await gunzip(packed))) as T;
}

/* ------------------------------------------------------------------ code de secours */

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I
export const PBKDF2_ITERATIONS = 600_000;

/** 24 caractères (120 bits), en 6 groupes de 4. */
export function newRecoveryCode(): string {
  const bytes = randomBytes(24);
  const chars = Array.from(bytes, (b) => RECOVERY_ALPHABET[b & 31]);
  return chars.join('').match(/.{4}/g)!.join('-');
}

/** Majuscules, sans espaces ni tirets. */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '');
}

async function recoveryKey(code: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', enc.encode(normalizeRecoveryCode(code)), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export interface RecoveryBox extends Sealed {
  salt: string;
  iter: number;
}

export async function sealWithRecovery(
  k: Uint8Array<ArrayBuffer>,
  code: string,
  profileId: string,
): Promise<RecoveryBox> {
  const salt = randomBytes(16);
  const s = await seal(await recoveryKey(code, salt, PBKDF2_ITERATIONS), k, `recovery|${profileId}`);
  return { ...s, salt: b64(salt), iter: PBKDF2_ITERATIONS };
}

export async function openWithRecovery(
  box: RecoveryBox,
  code: string,
  profileId: string,
): Promise<Uint8Array<ArrayBuffer>> {
  // Nombre de tours imposé : un serveur ne peut pas l'abaisser pour faciliter une attaque.
  if (box.iter !== PBKDF2_ITERATIONS) throw new Error('paramètres inattendus');
  const k = await open(await recoveryKey(code, unb64(box.salt), box.iter), box, `recovery|${profileId}`);
  if (k.length !== 32) throw new Error('clé de profil invalide');
  return k;
}

/* ------------------------------------------------------------------ télécommande */

/**
 * Clé de la télécommande, dérivée de la clé du profil (HKDF) : jamais la clé du profil elle-même,
 * pour qu'un message de télécommande ne puisse pas servir ailleurs (et inversement).
 */
export async function remoteKey(k: Uint8Array<ArrayBuffer>, profileId: string): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', k, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(`pulse-remote|${profileId}`) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealMessage(key: CryptoKey, plain: string, aad: string): Promise<Sealed> {
  return seal(key, enc.encode(plain), aad);
}

export async function openMessage(key: CryptoKey, s: Sealed, aad: string): Promise<string> {
  return new TextDecoder().decode(await open(key, s, aad));
}
