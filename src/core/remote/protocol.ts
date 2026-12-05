/**
 * Télécommande Pulse : le téléphone pilote la lecture sur un PC.
 *
 * Les commandes passent par Jellyfin (commande générale « SendString » envoyée à la session du PC),
 * mais Jellyfin ne sert que de messager : chaque commande est chiffrée et authentifiée (AES-256-GCM)
 * avec une clé dérivée de la clé du profil synchronisé. Seul un appareil autorisé dans la
 * synchronisation peut donc produire une commande acceptée ; connaître le compte Jellyfin ne suffit pas.
 *
 * Chaque commande est liée au profil et à l'appareil visé (données authentifiées), datée (± 60 s)
 * et porte un nonce unique : une commande interceptée ne peut ni être rejouée ni envoyée à un autre PC.
 */
import { openMessage, sealMessage, unb64, b64, type Sealed } from '../sync/crypto';

export const WIRE_PREFIX = 'pulse-rc1.';
/** Écart toléré entre les horloges du téléphone et du PC. */
export const MAX_SKEW_MS = 60_000;
/** Taille maximale d'une file transférée. */
export const MAX_IDS = 200;
const MAX_WIRE = 32_000;

export type RemoteCommand =
  | { t: 'load'; ids: string[]; index: number; pos: number }
  | { t: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'stop' }
  | { t: 'seek'; pos: number }
  | { t: 'vol'; v: number };

export interface Envelope {
  v: 1;
  /** Appareil qui envoie (identifiant Jellyfin) et son nom, pour l'afficher sur le PC. */
  from: string;
  name: string;
  /** Appareil visé. */
  to: string;
  ts: number;
  n: string;
  c: RemoteCommand;
}

const aad = (profileId: string, to: string) => `rc|${profileId}|${to}`;

export async function encodeCommand(
  key: CryptoKey,
  profileId: string,
  env: Omit<Envelope, 'v' | 'ts' | 'n'>,
  now = Date.now(),
): Promise<string> {
  const n = b64(crypto.getRandomValues(new Uint8Array(16)));
  const full: Envelope = { v: 1, ...env, ts: now, n };
  const s = await sealMessage(key, JSON.stringify(full), aad(profileId, env.to));
  return `${WIRE_PREFIX}${s.iv}.${s.ct}`;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const int = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export function validCommand(c: unknown): c is RemoteCommand {
  if (!c || typeof c !== 'object') return false;
  const o = c as Record<string, unknown>;
  switch (o.t) {
    case 'load':
      return (
        Array.isArray(o.ids) &&
        o.ids.length > 0 &&
        o.ids.length <= MAX_IDS &&
        o.ids.every((i) => typeof i === 'string' && ID.test(i)) &&
        int(o.index, 0, o.ids.length - 1) &&
        int(o.pos, 0, 86_400_000)
      );
    case 'play':
    case 'pause':
    case 'toggle':
    case 'next':
    case 'prev':
    case 'stop':
      return true;
    case 'seek':
      return int(o.pos, 0, 86_400_000);
    case 'vol':
      return int(o.v, 0, 100);
    default:
      return false;
  }
}

/** Garde la trace des nonces récents : une commande déjà vue est refusée. */
export class ReplayGuard {
  private seen = new Map<string, number>();
  accept(n: string, ts: number, now = Date.now()): boolean {
    for (const [k, at] of this.seen) if (now - at > 2 * MAX_SKEW_MS) this.seen.delete(k);
    if (this.seen.has(n) || this.seen.size > 2000) return false;
    this.seen.set(n, ts);
    return true;
  }
}

/** Ouvre et vérifie une commande reçue ; `null` si elle doit être ignorée (sans dire pourquoi). */
export async function decodeCommand(
  key: CryptoKey,
  profileId: string,
  me: string,
  wire: unknown,
  guard: ReplayGuard,
  now = Date.now(),
): Promise<Envelope | null> {
  if (typeof wire !== 'string' || wire.length > MAX_WIRE || !wire.startsWith(WIRE_PREFIX)) return null;
  const parts = wire.slice(WIRE_PREFIX.length).split('.');
  if (parts.length !== 2) return null;
  const sealed: Sealed = { iv: parts[0], ct: parts[1] };
  let env: Envelope;
  try {
    unb64(sealed.iv);
    env = JSON.parse(await openMessage(key, sealed, aad(profileId, me))) as Envelope;
  } catch {
    return null;
  }
  if (!env || env.v !== 1 || env.to !== me) return null;
  if (typeof env.from !== 'string' || !ID.test(env.from) || env.from === me) return null;
  if (typeof env.ts !== 'number' || Math.abs(now - env.ts) > MAX_SKEW_MS) return null;
  if (typeof env.n !== 'string' || env.n.length > 64) return null;
  if (!validCommand(env.c)) return null;
  if (!guard.accept(env.n, env.ts, now)) return null;
  const name =
    typeof env.name === 'string'
      ? [...env.name]
          .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) !== 0x7f)
          .join('')
          .slice(0, 64)
      : '';
  return { ...env, name };
}
