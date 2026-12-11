import type { JellyfinClient } from '../core/jellyfin/client';
import { refetch } from './cache';
import { setFavoriteOverride } from './favorites';
import { setDislikedFromServer } from './likes';

/**
 * Mises à jour en temps réel depuis Jellyfin (connexion temps réel du serveur, sur le téléphone comme sur le PC) :
 * un titre, un album ou un artiste aimé (ou plus aimé) sur un autre appareil ou dans Jellyfin Web
 * apparaît ici en une à deux secondes, sans attendre l'expiration du cache.
 * On ne lit que les messages « UserDataChanged » du compte connecté ; le reste est ignoré.
 */

let client: JellyfinClient | null = null;
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let keepAlive: ReturnType<typeof setInterval> | undefined;
let refresh: ReturnType<typeof setTimeout> | undefined;
let failures = 0;

export function startLive(c: JellyfinClient) {
  stopLive();
  client = c;
  document.addEventListener('visibilitychange', onVisible);
  open();
}

export function stopLive() {
  document.removeEventListener('visibilitychange', onVisible);
  client = null;
  clearTimeout(retry);
  clearInterval(keepAlive);
  const ws = socket;
  socket = null;
  ws?.close();
}

function onVisible() {
  if (document.visibilityState !== 'visible' || !client) return;
  if (!socket) {
    failures = 0;
    open();
  }
  // Ce qui a pu changer pendant que l'app dormait (la connexion ne tourne pas en arrière-plan sur Android).
  scheduleRefresh(0);
}

function socketUrl(c: JellyfinClient) {
  const u = new URL(c.session.serverUrl.replace(/\/+$/, '') + '/socket');
  if (u.protocol !== 'https:') throw new Error('https');
  u.protocol = 'wss:';
  // Pas d'en-tête possible sur un WebSocket : jeton dans l'adresse (ApiKey pour Jellyfin 10.10+, api_key avant),
  // connexion chiffrée vers le seul serveur configuré.
  u.searchParams.set('ApiKey', c.session.token);
  u.searchParams.set('api_key', c.session.token);
  u.searchParams.set('deviceId', c.session.deviceId);
  return u.toString();
}

function open() {
  const c = client;
  if (!c || socket) return;
  let ws: WebSocket;
  try {
    ws = new WebSocket(socketUrl(c));
  } catch {
    return reconnectLater();
  }
  socket = ws;
  ws.onopen = () => {
    failures = 0;
  };
  ws.onmessage = (e) => onMessage(e.data);
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    clearInterval(keepAlive);
    if (client && document.visibilityState === 'visible') reconnectLater();
  };
  ws.onerror = () => ws.close();
}

function reconnectLater() {
  clearTimeout(retry);
  failures++;
  retry = setTimeout(open, Math.min(3_000 * 2 ** Math.min(failures, 5), 2 * 60_000));
}

function scheduleRefresh(ms = 600) {
  clearTimeout(refresh);
  refresh = setTimeout(() => {
    refetch('favorites:');
    refetch('library');
    refetch('home:favTracks');
  }, ms);
}

interface UserData {
  ItemId?: unknown;
  IsFavorite?: unknown;
  Likes?: unknown;
}

function onMessage(data: unknown) {
  if (typeof data !== 'string' || data.length > 256_000) return;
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
  if (msg.MessageType !== 'UserDataChanged' || !client) return;
  const d = msg.Data as { UserId?: unknown; UserDataList?: unknown } | undefined;
  if (!d || !Array.isArray(d.UserDataList)) return;
  if (typeof d.UserId === 'string' && norm(d.UserId) !== norm(client.session.userId)) return;
  let changed = false;
  for (const u of d.UserDataList.slice(0, 500) as UserData[]) {
    if (typeof u?.ItemId !== 'string' || u.ItemId.length > 64) continue;
    const id = norm(u.ItemId);
    if (typeof u.IsFavorite === 'boolean') {
      setFavoriteOverride(id, u.IsFavorite);
      changed = true;
    }
    if (u.Likes === false || u.Likes === true || u.Likes === null) setDislikedFromServer(id, u.Likes === false);
  }
  if (changed) scheduleRefresh();
}

/** Jellyfin écrit parfois les identifiants avec des tirets : Pulse les utilise sans. */
function norm(id: string) {
  return id.replace(/-/g, '').toLowerCase();
}
