import { useSyncExternalStore } from 'react';
import { mapTrack, type JellyfinClient } from '../core/jellyfin/client';
import type { Track } from '../core/jellyfin/types';
import { encodeCommand, MAX_IDS, type RemoteCommand } from '../core/remote/protocol';
import { approvedDevices, remoteContext } from './sync';
import { getPosition } from './player';
import { toast } from './toast';
import { t } from '../i18n';

/**
 * Télécommande, côté téléphone : liste des PC Pulse contrôlables, transfert de la lecture,
 * commandes, état du PC (lu dans les sessions Jellyfin, que Pulse pour Windows tient à jour).
 */

export interface RemoteTarget {
  sessionId: string;
  deviceId: string;
  name: string;
  os: string;
}

export interface RemoteNow {
  track?: Track;
  positionMs: number;
  durationMs: number;
  paused: boolean;
  volume: number;
  /** Moment de la mesure, pour faire avancer la position entre deux lectures. */
  at: number;
}

interface RemoteState {
  target: RemoteTarget | null;
  now: RemoteNow | null;
}

let state: RemoteState = { target: null, now: null };
const subs = new Set<() => void>();
function set(patch: Partial<RemoteState>) {
  state = { ...state, ...patch };
  subs.forEach((s) => s());
}
export function useRemote() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  );
}
export function getRemote() {
  return state;
}

/** Position estimée maintenant (la dernière lecture date d'une ou deux secondes). */
export function remotePosition(now: RemoteNow | null, at = Date.now()) {
  if (!now) return 0;
  const p = now.paused ? now.positionMs : now.positionMs + (at - now.at);
  return Math.max(0, now.durationMs ? Math.min(p, now.durationMs) : p);
}

/* ------------------------------------------------------------------ appareils */

type Raw = Record<string, unknown>;

function supportsPulseRemote(s: Raw) {
  const caps = (s.Capabilities as Raw | undefined)?.SupportedCommands ?? s.SupportedCommands;
  return Array.isArray(caps) && caps.includes('SendString');
}

/** PC Pulse du profil synchronisé, ouverts et qui ont accepté d'être contrôlés. */
export async function listTargets(client: JellyfinClient): Promise<RemoteTarget[]> {
  const approved = await approvedDevices();
  if (!approved.length) return [];
  const sessions = await client.get<Raw[]>('/Sessions', {
    controllableByUserId: client.session.userId,
    activeWithinSeconds: 900,
  });
  const out: RemoteTarget[] = [];
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (s.Client !== 'Pulse' || typeof s.Id !== 'string' || typeof s.DeviceId !== 'string') continue;
    if (!supportsPulseRemote(s)) continue;
    const dev = approved.find((d) => d.id === s.DeviceId);
    if (!dev?.card) continue;
    if (out.some((o) => o.deviceId === s.DeviceId)) continue;
    out.push({
      sessionId: s.Id,
      deviceId: s.DeviceId,
      name: dev.card.name || String(s.DeviceName ?? ''),
      os: dev.card.os,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ commandes */

let client: JellyfinClient | null = null;

async function send(target: RemoteTarget, c: RemoteCommand) {
  const ctx = await remoteContext();
  if (!ctx || !client) throw new Error('sync');
  const wire = await encodeCommand(ctx.key, ctx.profileId, {
    from: ctx.deviceId,
    name: ctx.name,
    to: target.deviceId,
    c,
  });
  await client.post(`/Sessions/${encodeURIComponent(target.sessionId)}/Command`, {
    Name: 'SendString',
    Arguments: { String: wire },
  });
}

/** Commande vers le PC piloté, avec mise à jour immédiate de l'affichage. */
export async function remoteCommand(c: RemoteCommand) {
  const target = state.target;
  if (!target) return;
  const now = state.now;
  if (now) {
    const pos = remotePosition(now);
    if (c.t === 'toggle') set({ now: { ...now, positionMs: pos, at: Date.now(), paused: !now.paused } });
    if (c.t === 'seek') set({ now: { ...now, positionMs: c.pos, at: Date.now() } });
    if (c.t === 'vol') set({ now: { ...now, volume: c.v } });
  }
  try {
    await send(target, c);
    if (c.t !== 'vol') poll(600);
  } catch {
    toast(t('remote.failed'));
  }
}

interface PlayerLike {
  queue: Track[];
  index: number;
  isPlaying: boolean;
  current: Track | null;
  toggle(): Promise<void>;
  skipTo(i: number, o?: { keepState?: boolean }): Promise<void>;
  seek(ms: number): Promise<void>;
  playTracks(tracks: Track[], start?: number): Promise<void>;
}

/** Envoie la lecture en cours sur le PC (même file, même titre, même position) ; le téléphone se tait. */
export async function transferTo(c: JellyfinClient, target: RemoteTarget, player: PlayerLike) {
  client = c;
  const cur = player.current;
  if (!cur) throw new Error('empty');
  const from = Math.max(0, Math.min(player.index - 20, player.queue.length - MAX_IDS));
  const ids = player.queue.slice(from, from + MAX_IDS).map((tr) => tr.id);
  const index = Math.max(0, ids.indexOf(cur.id));
  const pos = Math.round(getPosition().positionMs);
  await send(target, { t: 'load', ids, index, pos });
  if (player.isPlaying) await player.toggle();
  set({
    target,
    now: {
      track: cur,
      positionMs: pos,
      durationMs: cur.durationMs ?? 0,
      paused: false,
      volume: state.now?.volume ?? 100,
      at: Date.now(),
    },
  });
  missed = 0;
  poll(1500);
}

/** Ramène la musique sur le téléphone, là où le PC en est. */
export async function bringBack(player: PlayerLike) {
  const target = state.target;
  if (!target) return;
  await refresh().catch(() => undefined);
  const now = state.now;
  stopPolling();
  set({ target: null, now: null });
  await send(target, { t: 'stop' }).catch(() => undefined);
  const track = now?.track;
  if (!track) return;
  const pos = remotePosition(now);
  const i = player.queue.findIndex((tr) => tr.id === track.id);
  if (i >= 0) await player.skipTo(i);
  else await player.playTracks([track], 0);
  if (pos > 1000) await player.seek(pos);
}

/** Quitte la télécommande sans rien envoyer (déconnexion, PC disparu). */
export function leaveRemote() {
  stopPolling();
  if (state.target) set({ target: null, now: null });
}

/* ------------------------------------------------------------------ état du PC */

let timer: ReturnType<typeof setTimeout> | undefined;
let missed = 0;
/** Le lecteur plein écran est ouvert : rafraîchissement plus fréquent. */
let focused = false;
export function setRemoteFocus(on: boolean) {
  focused = on;
  if (on && state.target) poll(0);
}

function stopPolling() {
  clearTimeout(timer);
  timer = undefined;
}

function poll(delay: number) {
  stopPolling();
  if (!state.target) return;
  timer = setTimeout(async () => {
    try {
      await refresh();
    } catch {
      /* réseau : on réessaie */
    }
    if (!state.target) return;
    const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
    poll(!visible ? 30_000 : focused ? 2_000 : 5_000);
  }, delay);
}

async function refresh() {
  const target = state.target;
  if (!target || !client) return;
  const sessions = await client.get<Raw[]>('/Sessions', { deviceId: target.deviceId });
  const s = (Array.isArray(sessions) ? sessions : []).find(
    (x) => x.Id === target.sessionId || x.DeviceId === target.deviceId,
  );
  if (state.target !== target) return;
  if (!s) {
    if (++missed >= 3) {
      leaveRemote();
      toast(t('remote.lost', { name: target.name }));
    }
    return;
  }
  missed = 0;
  if (s.Id !== target.sessionId && typeof s.Id === 'string') set({ target: { ...target, sessionId: s.Id } });
  const item = s.NowPlayingItem as Raw | undefined;
  const ps = (s.PlayState as Raw | undefined) ?? {};
  const track = item ? mapTrack(item) : state.now?.track;
  const paused = item ? ps.IsPaused === true : true;
  // Le PC n'envoie pas sa position avant qu'une écoute compte (voir core/listen.ts) : on l'estime alors
  // à partir de la dernière connue, tant que c'est le même titre.
  const prev = state.now;
  const positionMs =
    typeof ps.PositionTicks === 'number'
      ? Math.round(ps.PositionTicks / 10_000)
      : prev && prev.track?.id === track?.id
        ? prev.positionMs + (prev.paused ? 0 : Date.now() - prev.at)
        : 0;
  set({
    now: {
      track,
      positionMs: Math.min(positionMs, track?.durationMs || positionMs),
      durationMs: track?.durationMs ?? 0,
      paused,
      volume: typeof ps.VolumeLevel === 'number' ? ps.VolumeLevel : (state.now?.volume ?? 100),
      at: Date.now(),
    },
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.target) poll(0);
  });
}
