import { useSyncExternalStore } from 'react';
import type { JellyfinClient } from '../core/jellyfin/client';
import { decodeCommand, ReplayGuard, type Envelope } from '../core/remote/protocol';
import { isDesktop } from '../platform/desktop';
import { vaultGet, vaultReady, vaultSet } from '../platform/vault';
import { getSyncState, onSyncChange, remoteContext } from './sync';

/**
 * Télécommande, côté PC (Pulse pour Windows) : rien n'est actif tant que l'utilisateur n'a pas
 * accepté d'être contrôlé. Une fois accepté (et l'appareil dans le profil synchronisé) :
 *  - Pulse déclare à Jellyfin qu'il accepte la seule commande générale « SendString » ;
 *  - il écoute la connexion temps réel de Jellyfin (WebSocket, vers le serveur configuré seulement) ;
 *  - chaque message est déchiffré et vérifié (protocol.ts) ; tout le reste est ignoré, y compris les
 *    commandes de lecture standard de Jellyfin, que n'importe quel client du compte pourrait envoyer.
 */

const V = { allow: 'remote.allow', asked: 'remote.asked' } as const;

export function remoteAllowed() {
  return vaultReady() && vaultGet<boolean>(V.allow) === true;
}

/** La question a déjà été posée (accepté ou « plus tard ») : on ne la repose pas d'office. */
export function remoteAsked() {
  return !vaultReady() || vaultGet<boolean>(V.asked) === true || vaultGet<boolean>(V.allow) !== undefined;
}

export async function setRemoteAllowed(on: boolean) {
  await vaultSet(V.allow, on);
  await vaultSet(V.asked, true);
  void reconcile();
  emit();
}

export async function postponeRemote() {
  await vaultSet(V.asked, true);
  emit();
}

/* ------------------------------------------------------------------ qui contrôle */

interface HostState {
  /** Dernier appareil qui a envoyé une commande, et quand. */
  controller: { name: string; at: number } | null;
  listening: boolean;
}
let state: HostState = { controller: null, listening: false };
const subs = new Set<() => void>();
function emit(patch: Partial<HostState> = {}) {
  state = { ...state, ...patch };
  subs.forEach((s) => s());
}
export function useRemoteHost() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  );
}

type Handler = (env: Envelope) => void | Promise<void>;
let handler: Handler | null = null;
/** L'interface (qui a accès au lecteur) exécute les commandes vérifiées. */
export function onRemoteCommand(h: Handler) {
  handler = h;
  return () => {
    if (handler === h) handler = null;
  };
}

/* ------------------------------------------------------------------ connexion temps réel */

let client: JellyfinClient | null = null;
let socket: WebSocket | null = null;
let keepAlive: ReturnType<typeof setInterval> | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
let unsub: (() => void) | null = null;
const guard = new ReplayGuard();

export function startRemoteHost(c: JellyfinClient) {
  if (!isDesktop()) return;
  client = c;
  unsub?.();
  unsub = onSyncChange(() => void reconcile());
  void reconcile();
}

export function stopRemoteHost() {
  unsub?.();
  unsub = null;
  close();
  client = null;
  emit({ controller: null });
}

function wanted() {
  return !!client && remoteAllowed() && getSyncState().status === 'linked';
}

async function reconcile() {
  if (!client) return;
  if (wanted()) {
    if (!socket) open();
  } else if (socket || state.listening) {
    close();
    // Plus de commande acceptée : Jellyfin ne propose plus ce PC.
    await declare(false).catch(() => undefined);
  }
}

async function declare(on: boolean) {
  if (!client) return;
  await client.post('/Sessions/Capabilities/Full', {
    PlayableMediaTypes: ['Audio'],
    SupportedCommands: on ? ['SendString'] : [],
    SupportsMediaControl: on,
    SupportsPersistentIdentifier: true,
  });
}

function socketUrl(c: JellyfinClient) {
  const u = new URL(c.session.serverUrl.replace(/\/+$/, '') + '/socket');
  if (u.protocol !== 'https:') throw new Error('https');
  u.protocol = 'wss:';
  // Les navigateurs ne permettent pas d'en-tête sur un WebSocket : le jeton passe dans l'adresse,
  // comme pour le client web officiel de Jellyfin (connexion chiffrée, vers ton serveur seulement).
  // ApiKey : Jellyfin 10.10+ (le seul accepté si les anciennes méthodes sont coupées) ; api_key : serveurs plus anciens.
  u.searchParams.set('ApiKey', c.session.token);
  u.searchParams.set('api_key', c.session.token);
  u.searchParams.set('deviceId', c.session.deviceId);
  return u.toString();
}

function open() {
  const c = client;
  if (!c) return;
  let ws: WebSocket;
  try {
    ws = new WebSocket(socketUrl(c));
  } catch {
    return schedule();
  }
  socket = ws;
  ws.onopen = () => {
    failures = 0;
    emit({ listening: true });
    void declare(true).catch(() => undefined);
  };
  ws.onmessage = (e) => void onMessage(e.data);
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    clearInterval(keepAlive);
    emit({ listening: false });
    if (wanted()) schedule();
  };
  ws.onerror = () => ws.close();
}

function schedule() {
  clearTimeout(retry);
  failures++;
  retry = setTimeout(() => void reconcile(), Math.min(5_000 * 2 ** Math.min(failures, 5), 5 * 60_000));
}

function close() {
  clearTimeout(retry);
  clearInterval(keepAlive);
  const ws = socket;
  socket = null;
  ws?.close();
  if (state.listening) emit({ listening: false });
}

async function onMessage(data: unknown) {
  if (typeof data !== 'string' || data.length > 64_000) return;
  let msg: { MessageType?: unknown; Data?: unknown };
  try {
    msg = JSON.parse(data);
  } catch {
    return;
  }
  if (msg.MessageType === 'ForceKeepAlive') {
    const sec = typeof msg.Data === 'number' && msg.Data > 0 ? msg.Data : 60;
    clearInterval(keepAlive);
    keepAlive = setInterval(() => socket?.send(JSON.stringify({ MessageType: 'KeepAlive' })), (sec * 1000) / 2);
    return;
  }
  if (msg.MessageType !== 'GeneralCommand') return;
  const d = msg.Data as { Name?: unknown; Arguments?: { String?: unknown } } | undefined;
  if (d?.Name !== 'SendString') return;
  const ctx = await remoteContext();
  if (!ctx || !remoteAllowed()) return;
  const env = await decodeCommand(ctx.key, ctx.profileId, ctx.deviceId, d.Arguments?.String, guard);
  if (!env) return;
  emit({ controller: { name: env.name, at: Date.now() } });
  await handler?.(env);
}
