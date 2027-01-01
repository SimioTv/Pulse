import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { JellyfinClient } from '../core/jellyfin/client';
import type { RepeatMode, Track } from '../core/jellyfin/types';
import { NativePlayer, type NativeQueueItem, type NativeState } from '../platform/player';
import { isCellular, isOnline } from '../platform/network';
import { useClient } from './auth';
import { hiddenIn, isDisliked } from './likes';
import { continuation } from './taste';
import { logListen, updateListen } from './journal';
import { listenThresholdMs } from '../core/listen';
import { vaultGet, vaultRemove, vaultSet } from '../platform/vault';
import { isDownloaded } from './downloads';
import { getSettings, onSettingsChange } from './settings';
import { toast } from './toast';
import { getLang, t } from '../i18n';

/* ------------------------------------------------------------------ position */
// La position change deux fois par seconde : store séparé pour ne pas re-rendre toute l'app.

interface Position {
  positionMs: number;
  durationMs: number;
  bufferedMs: number;
}
let position: Position = { positionMs: 0, durationMs: 0, bufferedMs: 0 };
const posSubs = new Set<() => void>();
function setPosition(p: Position) {
  if (
    p.positionMs === position.positionMs &&
    p.durationMs === position.durationMs &&
    p.bufferedMs === position.bufferedMs
  )
    return;
  position = p;
  posSubs.forEach((s) => s());
}
export function getPosition() {
  return position;
}
export function usePosition() {
  return useSyncExternalStore(
    (cb) => {
      posSubs.add(cb);
      return () => posSubs.delete(cb);
    },
    () => position,
  );
}

/* ------------------------------------------------------------------ titre en cours (léger) */
// Les listes de titres n'ont besoin que de « quel titre joue ? » : store dédié pour éviter
// de re-rendre des centaines de lignes à chaque changement d'état du lecteur.

let nowPlaying: { id: string | null; isPlaying: boolean } = { id: null, isPlaying: false };
const nowSubs = new Set<() => void>();
function setNowPlaying(id: string | null, isPlaying: boolean) {
  if (nowPlaying.id === id && nowPlaying.isPlaying === isPlaying) return;
  nowPlaying = { id, isPlaying };
  nowSubs.forEach((s) => s());
}
export function useNowPlaying() {
  return useSyncExternalStore(
    (cb) => {
      nowSubs.add(cb);
      return () => nowSubs.delete(cb);
    },
    () => nowPlaying,
  );
}

/* ------------------------------------------------------------------ minuterie */

interface Sleep {
  remainingMs: number;
  endOfTrack: boolean;
}
let sleep: Sleep = { remainingMs: 0, endOfTrack: false };
const sleepSubs = new Set<() => void>();
function setSleep(next: Sleep) {
  // Arrondi à la seconde pour limiter les rendus.
  const rounded = { remainingMs: Math.ceil(next.remainingMs / 1000) * 1000, endOfTrack: next.endOfTrack };
  if (rounded.remainingMs === sleep.remainingMs && rounded.endOfTrack === sleep.endOfTrack) return;
  sleep = rounded;
  sleepSubs.forEach((s) => s());
}
export function useSleep() {
  return useSyncExternalStore(
    (cb) => {
      sleepSubs.add(cb);
      return () => sleepSubs.delete(cb);
    },
    () => sleep,
  );
}
export async function setSleepTimer(opts: { minutes?: number; endOfTrack?: boolean }) {
  await NativePlayer.setSleepTimer({ ...opts, finishTrack: getSettings().sleepFinishTrack });
  if (!opts.minutes && !opts.endOfTrack) setSleep({ remainingMs: 0, endOfTrack: false });
  else setSleep({ remainingMs: (opts.minutes ?? 0) * 60000, endOfTrack: !!opts.endOfTrack });
}

/* ------------------------------------------------------------------ session sauvegardée */

interface SavedSession {
  queue: Track[];
  index: number;
  positionMs: number;
  repeat: RepeatMode;
  shuffle: boolean;
  original: Track[] | null;
  source: QueueSource | null;
}

function readSession(): SavedSession | null {
  const saved = vaultGet<SavedSession>('session');
  return saved && typeof saved === 'object' && Array.isArray(saved.queue) ? saved : null;
}

export function clearSavedSession() {
  vaultRemove('session');
}

/* ------------------------------------------------------------------ état */

export interface QueueSource {
  type: 'album' | 'artist' | 'playlist' | 'search' | 'mix' | 'favorites' | 'tracks';
  id?: string;
  name: string;
}

interface PlayerState {
  queue: Track[];
  index: number;
  isPlaying: boolean;
  buffering: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  original: Track[] | null;
  source: QueueSource | null;
}

interface PlayerApi extends PlayerState {
  current: Track | null;
  playTracks(tracks: Track[], start?: number, opts?: { shuffle?: boolean; source?: QueueSource }): Promise<void>;
  toggle(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  seek(ms: number): Promise<void>;
  /** `keepState` : garde la lecture ou la pause en cours au lieu de lancer la lecture. */
  skipTo(index: number, opts?: { keepState?: boolean }): Promise<void>;
  playNext(tracks: Track[]): Promise<void>;
  addToQueue(tracks: Track[]): Promise<void>;
  removeAt(index: number): Promise<void>;
  move(from: number, to: number): Promise<void>;
  cycleRepeat(): Promise<void>;
  toggleShuffle(): Promise<void>;
}

const Ctx = createContext<PlayerApi | null>(null);

function shuffled<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Garde les titres qui passent le filtre ; le point de départ suit le titre choisi (ou le suivant gardé). */
function keep(tracks: Track[], start: number, ok: (tr: Track) => boolean) {
  const kept: Track[] = [];
  let next = -1;
  tracks.forEach((tr, i) => {
    if (!ok(tr)) return;
    if (next < 0 && i >= start) next = kept.length;
    kept.push(tr);
  });
  return { tracks: kept, start: next < 0 ? 0 : next };
}

function toNative(client: JellyfinClient, t: Track): NativeQueueItem {
  const settings = getSettings();
  const downloaded = isDownloaded(t.id);
  // Titre téléchargé : même URL que le téléchargement, lue depuis le cache hors ligne.
  const source = downloaded
    ? { url: client.downloadUrl(t, settings.downloadQuality), mimeType: undefined, playSessionId: undefined }
    : client.playbackSource(t, isCellular() ? settings.qualityMobile : settings.quality);
  return {
    id: t.id,
    url: source.url,
    mimeType: source.mimeType,
    playSessionId: source.playSessionId,
    cacheKey: downloaded ? `dl:${t.id}` : undefined,
    gainDb: t.gainDb,
    title: t.title,
    artist: t.artist,
    album: t.album,
    albumArtist: t.albumArtist,
    artworkUrl: client.imageUrl(t.imageId, t.imageTag, 600),
    track: t,
  };
}

const INITIAL: PlayerState = {
  queue: [],
  index: -1,
  isPlaying: false,
  buffering: false,
  repeat: 'off',
  shuffle: false,
  original: null,
  source: null,
};

export function PlayerProvider({ children }: { children: ReactNode }) {
  const client = useClient();
  const [state, setState] = useState<PlayerState>(INITIAL);
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastError = useRef<string | undefined>(undefined);
  const resyncing = useRef(false);
  const busy = useRef(0);
  const nativeCount = useRef(-1);

  const native = useCallback((items: Track[]) => items.map((tr) => toNative(client, tr)), [client]);

  const resync = useCallback(async () => {
    if (resyncing.current) return;
    resyncing.current = true;
    try {
      const s = await NativePlayer.getState();
      nativeCount.current = s.items.length;
      setState((prev) => ({
        ...prev,
        queue: s.items,
        index: s.index,
        isPlaying: s.isPlaying,
        buffering: s.buffering,
        repeat: s.repeat,
        original: s.items.length === prev.queue.length ? prev.original : null,
        shuffle: s.items.length === prev.queue.length ? prev.shuffle : false,
      }));
      setPosition({ positionMs: s.positionMs, durationMs: s.durationMs, bufferedMs: s.bufferedMs });
    } catch {
      /* ignore */
    } finally {
      resyncing.current = false;
    }
  }, []);

  const lastEvent = useRef<NativeState | null>(null);
  const lastSave = useRef(0);

  const persist = useCallback((st: PlayerState, positionMs: number) => {
    if (!st.queue.length) return;
    const data: SavedSession = {
      queue: st.queue.slice(0, 1000),
      index: st.index,
      positionMs,
      repeat: st.repeat,
      shuffle: st.shuffle,
      original: st.original ? st.original.slice(0, 1000) : null,
      source: st.source,
    };
    vaultSet('session', data);
  }, []);

  // Sauvegarde dès que la file change (le reste est fait au fil des évènements de lecture).
  useEffect(() => {
    persist(state, position.positionMs);
  }, [state.queue, state.index, state.repeat, state.shuffle, state.source, persist]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Reprend la dernière écoute (en pause) si le service natif est vide. */
  const restoreSession = useCallback(async () => {
    if (!getSettings().resumeOnStart) return;
    if (stateRef.current.queue.length || nativeCount.current !== 0) return;
    const saved = readSession();
    if (!saved || !saved.queue.length) return;
    const index = Math.max(0, Math.min(saved.index, saved.queue.length - 1));
    busy.current++;
    try {
      setState((p) => ({
        ...p,
        queue: saved.queue,
        index,
        repeat: saved.repeat ?? 'off',
        shuffle: !!saved.shuffle,
        original: saved.original ?? null,
        source: saved.source ?? null,
        isPlaying: false,
        buffering: false,
      }));
      setPosition({ positionMs: saved.positionMs ?? 0, durationMs: saved.queue[index].durationMs, bufferedMs: 0 });
      await NativePlayer.setQueue({
        items: saved.queue.map((tr) => toNative(client, tr)),
        startIndex: index,
        startPositionMs: saved.positionMs ?? 0,
        play: false,
      });
      if (saved.repeat && saved.repeat !== 'off') await NativePlayer.setRepeatMode({ mode: saved.repeat });
    } catch {
      /* la file restera vide */
    } finally {
      busy.current = Math.max(0, busy.current - 1);
    }
  }, [client]);

  // Options du lecteur natif. La qualité « données mobiles » sert à ce que lance Android Auto,
  // la langue aux textes du widget et de la voiture.
  useEffect(() => {
    const s = getSettings();
    void NativePlayer.setOptions({
      normalize: s.normalize,
      streamQuality: s.qualityMobile,
      language: getLang(),
      fadeSeconds: s.crossfade,
      ahead: s.aheadBuffer,
      aheadWifiOnly: s.aheadWifiOnly,
    }).catch(() => undefined);
    return onSettingsChange((next, prev) => {
      if (
        next.normalize !== prev.normalize ||
        next.qualityMobile !== prev.qualityMobile ||
        next.crossfade !== prev.crossfade ||
        next.aheadBuffer !== prev.aheadBuffer ||
        next.aheadWifiOnly !== prev.aheadWifiOnly
      )
        void NativePlayer.setOptions({
          normalize: next.normalize,
          streamQuality: next.qualityMobile,
          fadeSeconds: next.crossfade,
          ahead: next.aheadBuffer,
          aheadWifiOnly: next.aheadWifiOnly,
        }).catch(() => undefined);
    });
  }, []);

  const apply = useCallback(
    (s: NativeState) => {
      const prev = stateRef.current;
      if (s.count !== prev.queue.length || (s.index >= 0 && prev.queue[s.index]?.id !== s.mediaId)) {
        void resync();
        return;
      }
      if (
        prev.index !== s.index ||
        prev.isPlaying !== s.isPlaying ||
        prev.buffering !== s.buffering ||
        prev.repeat !== s.repeat
      ) {
        setState((p) => ({ ...p, index: s.index, isPlaying: s.isPlaying, buffering: s.buffering, repeat: s.repeat }));
      }
      if (s.error && s.error !== lastError.current) {
        const known: Record<string, string> = {
          format: t('player.errFormat'),
          network: t('player.errNetwork'),
          decode: t('player.errDecode'),
        };
        toast(t('player.playbackError', { error: known[s.error] ?? s.error }));
      }
      lastError.current = s.error;
    },
    [resync],
  );

  // Journal d'écoute (récap) : temps réellement écouté par titre ; une écoute compte au seuil de listenThresholdMs.
  const listen = useRef<{
    id: string | null;
    startedAt: number;
    playedMs: number;
    lastPos: number;
    ref: Promise<{ ym: string; index: number } | null> | null;
  }>({ id: null, startedAt: 0, playedMs: 0, lastPos: 0, ref: null });
  const track = useCallback((s: NativeState) => {
    const l = listen.current;
    if (s.mediaId !== l.id) {
      if (l.ref) void l.ref.then((r) => r && updateListen(r, l.playedMs));
      listen.current = { id: s.mediaId ?? null, startedAt: Date.now(), playedMs: 0, lastPos: s.positionMs, ref: null };
      return;
    }
    const delta = s.positionMs - l.lastPos;
    l.lastPos = s.positionMs;
    // Avance normale seulement (pas de saut dans le titre, pas de retour en arrière).
    // L'état arrive toutes les 0,5 s Pulse affiché, toutes les 5 s en arrière-plan : seuil au-dessus des deux.
    if (s.isPlaying && delta > 0 && delta < 12_000) l.playedMs += delta;
    if (!l.ref && l.id) {
      const cur = stateRef.current.queue[s.index];
      if (cur && cur.id === l.id && l.playedMs >= listenThresholdMs(cur.durationMs || s.durationMs)) {
        l.ref = logListen(cur, l.startedAt, l.playedMs);
      }
    } else if (l.ref && !s.isPlaying) {
      void l.ref.then((r) => r && updateListen(r, l.playedMs));
    }
  }, []);

  // Écoute du service natif + restauration de la file au démarrage.
  useEffect(() => {
    let handle: { remove: () => Promise<void> } | undefined;
    let disposed = false;
    const onState = (s: NativeState) => {
      const wasPlaying = lastEvent.current?.isPlaying ?? false;
      lastEvent.current = s;
      track(s);
      // Durée inconnue du lecteur (début de flux) : on prend celle annoncée par Jellyfin.
      const known = stateRef.current.queue[s.index]?.durationMs ?? 0;
      setPosition({
        positionMs: s.positionMs,
        durationMs: s.durationMs > 0 ? s.durationMs : known,
        bufferedMs: s.bufferedMs,
      });
      setSleep({ remainingMs: s.sleepRemainingMs ?? 0, endOfTrack: !!s.sleepEndOfTrack });
      const now = Date.now();
      // Position seule toutes les 30 s (la file entière est réécrite, chiffrée, à chaque fois) ; la file
      // elle-même est sauvegardée dès qu'elle change, et la pause sauvegarde tout de suite.
      if (now - lastSave.current > 30_000 || (wasPlaying && !s.isPlaying)) {
        lastSave.current = now;
        persist(stateRef.current, s.positionMs);
      }
      if (busy.current > 0) return; // une commande est en cours : l'état optimiste fait foi
      apply(s);
    };
    (async () => {
      const h = await NativePlayer.addListener('state', onState);
      if (disposed) void h.remove();
      else handle = h;
      await resync();
      await restoreSession();
    })();
    return () => {
      disposed = true;
      void handle?.remove();
    };
  }, [resync, apply, restoreSession, persist, track]);

  const guard = useCallback(
    async (fn: () => Promise<void>) => {
      busy.current++;
      let failed = false;
      try {
        await fn();
      } catch (e) {
        failed = true;
        toast((e as Error).message || t('error.action'));
      }
      busy.current = Math.max(0, busy.current - 1);
      if (busy.current > 0) return;
      if (failed) void resync();
      else if (lastEvent.current) apply(lastEvent.current);
    },
    [resync, apply],
  );

  const playTracks = useCallback<PlayerApi['playTracks']>(
    (tracks, start = 0, opts = {}) =>
      guard(async () => {
        if (!isOnline()) {
          const playable = tracks.filter((tr) => isDownloaded(tr.id));
          if (!playable.length) {
            toast(t('player.offlineNotDownloaded'));
            return;
          }
          const startId = tracks[start]?.id;
          start = Math.max(
            0,
            playable.findIndex((tr) => tr.id === startId),
          );
          tracks = playable;
        }
        // Titres masqués dans cet album / cette playlist : sautés (comme chez Spotify).
        const src = opts.source;
        if (src && (src.type === 'album' || src.type === 'playlist') && src.id) {
          const hid = hiddenIn({ type: src.type, id: src.id });
          if (hid.size) ({ tracks, start } = keep(tracks, start, (tr) => !hid.has(tr.id)));
        }
        // Mix et radios : jamais de titre « je n'aime pas ».
        if (src?.type === 'mix') ({ tracks, start } = keep(tracks, start, (tr) => !isDisliked(tr.id, tr.disliked)));
        if (!tracks.length) return;
        let queue = tracks;
        let index = Math.max(0, Math.min(start, tracks.length - 1));
        let original: Track[] | null = null;
        if (opts.shuffle) {
          original = tracks;
          queue = shuffled(tracks);
          index = 0;
        }
        setState((p) => ({
          ...p,
          queue,
          index,
          original,
          shuffle: !!opts.shuffle,
          source: opts.source ?? null,
          buffering: true,
        }));
        setPosition({ positionMs: 0, durationMs: queue[index].durationMs, bufferedMs: 0 });
        await NativePlayer.setQueue({ items: native(queue), startIndex: index, play: true });
      }),
    [guard, native],
  );

  const toggle = useCallback(
    () =>
      guard(async () => {
        if (stateRef.current.isPlaying) await NativePlayer.pause();
        else await NativePlayer.play();
      }),
    [guard],
  );

  const next = useCallback(() => guard(() => NativePlayer.next()), [guard]);
  const previous = useCallback(() => guard(() => NativePlayer.previous()), [guard]);
  const seek = useCallback(
    (ms: number) =>
      guard(async () => {
        setPosition({ ...position, positionMs: ms });
        await NativePlayer.seekTo({ positionMs: Math.round(ms) });
      }),
    [guard],
  );
  const skipTo = useCallback(
    (index: number, opts?: { keepState?: boolean }) =>
      guard(() => NativePlayer.skipTo({ index, play: opts?.keepState ? stateRef.current.isPlaying : true })),
    [guard],
  );

  const playNext = useCallback(
    (tracks: Track[]) =>
      guard(async () => {
        const s = stateRef.current;
        if (s.index < 0) return playTracks(tracks, 0);
        const at = s.index + 1;
        setState((p) => {
          const queue = [...p.queue.slice(0, at), ...tracks, ...p.queue.slice(at)];
          let original = p.original;
          if (original) {
            const cur = p.queue[p.index];
            const oi = original.findIndex((tr) => tr.id === cur?.id);
            original = [...original.slice(0, oi + 1), ...tracks, ...original.slice(oi + 1)];
          }
          return { ...p, queue, original };
        });
        await NativePlayer.addItems({ items: native(tracks), index: at });
        toast(t('player.playNextDone', { n: tracks.length }));
      }),
    [guard, native, playTracks],
  );

  const addToQueue = useCallback(
    (tracks: Track[]) =>
      guard(async () => {
        const s = stateRef.current;
        if (s.index < 0) return playTracks(tracks, 0);
        setState((p) => ({
          ...p,
          queue: [...p.queue, ...tracks],
          original: p.original ? [...p.original, ...tracks] : null,
        }));
        await NativePlayer.addItems({ items: native(tracks) });
        toast(t('player.queuedDone', { n: tracks.length }));
      }),
    [guard, native, playTracks],
  );

  // Lecture continue : uniquement quand tout ce qui a été lancé volontairement se termine (option activée,
  // boucle désactivée). Les suggestions sont préparées dès que le dernier titre démarre, mais ajoutées
  // seulement dans ses 15 dernières secondes, si la boucle n'a pas été activée entre-temps : passer en
  // boucle à la fin d'un album boucle sur l'album seul, jamais sur des titres ajoutés.
  const extendedFor = useRef<string | null>(null);
  const pending = useRef<{ forId: string; tracks: Promise<Track[]> } | null>(null);
  useEffect(() => {
    const cur = state.queue[state.index];
    const isLast = !!cur && state.index === state.queue.length - 1;
    if (!isLast || state.repeat !== 'off' || !getSettings().autoplay || extendedFor.current === cur.id) return;
    if (pending.current?.forId !== cur.id && isOnline()) {
      const queue = stateRef.current.queue;
      const tracks = continuation(client, queue.slice(-30), new Set(queue.map((tr) => tr.id)));
      tracks.catch(() => undefined);
      pending.current = { forId: cur.id, tracks };
    }
    const check = () => {
      const now = stateRef.current;
      const last = now.queue[now.queue.length - 1];
      const p = getPosition();
      if (!last || last.id !== cur.id || now.index !== now.queue.length - 1) return;
      if (now.repeat !== 'off' || !getSettings().autoplay || extendedFor.current === cur.id) return;
      const remaining = (p.durationMs || last.durationMs) - p.positionMs;
      if (remaining > 15_000 || pending.current?.forId !== cur.id) return;
      extendedFor.current = cur.id;
      void pending.current.tracks
        .then(async (more) => {
          const again = stateRef.current;
          // La file ou la boucle ont pu changer pendant la requête.
          if (!more.length || again.repeat !== 'off' || again.queue[again.queue.length - 1]?.id !== cur.id) return;
          await guard(async () => {
            setState((p) => ({
              ...p,
              queue: [...p.queue, ...more],
              original: p.original ? [...p.original, ...more] : null,
            }));
            await NativePlayer.addItems({ items: native(more) });
          });
        })
        .catch(() => {
          // réseau : nouvel essai au prochain passage
          extendedFor.current = null;
          pending.current = null;
        });
    };
    posSubs.add(check);
    check();
    return () => {
      posSubs.delete(check);
    };
  }, [state.index, state.queue, state.repeat, client, guard, native]);

  const removeAt = useCallback(
    (index: number) =>
      guard(async () => {
        setState((p) => {
          const removed = p.queue[index];
          const queue = p.queue.filter((_, i) => i !== index);
          let original = p.original;
          if (original && removed) {
            const oi = original.findIndex((tr) => tr.id === removed.id);
            if (oi >= 0) original = original.filter((_, i) => i !== oi);
          }
          const newIndex = index < p.index ? p.index - 1 : p.index;
          return { ...p, queue, original, index: Math.min(newIndex, queue.length - 1) };
        });
        await NativePlayer.removeItem({ index });
      }),
    [guard],
  );

  const move = useCallback(
    (from: number, to: number) =>
      guard(async () => {
        setState((p) => {
          const queue = p.queue.slice();
          const [it] = queue.splice(from, 1);
          queue.splice(to, 0, it);
          let index = p.index;
          if (p.index === from) index = to;
          else if (from < p.index && to >= p.index) index--;
          else if (from > p.index && to <= p.index) index++;
          return { ...p, queue, index };
        });
        await NativePlayer.moveItem({ from, to });
      }),
    [guard],
  );

  const cycleRepeat = useCallback(
    () =>
      guard(async () => {
        const order: RepeatMode[] = ['off', 'all', 'one'];
        const mode = order[(order.indexOf(stateRef.current.repeat) + 1) % order.length];
        setState((p) => ({ ...p, repeat: mode }));
        await NativePlayer.setRepeatMode({ mode });
      }),
    [guard],
  );

  const toggleShuffle = useCallback(
    () =>
      guard(async () => {
        const s = stateRef.current;
        const cur = s.queue[s.index];
        if (!cur) {
          setState((p) => ({ ...p, shuffle: !p.shuffle }));
          return;
        }
        if (!s.shuffle) {
          const rest = shuffled(s.queue.filter((_, i) => i !== s.index));
          setState((p) => ({ ...p, shuffle: true, original: p.queue, queue: [cur, ...rest], index: 0 }));
          await NativePlayer.replaceAround({ before: [], after: native(rest) });
        } else {
          const orig = s.original ?? s.queue;
          let oi = orig.findIndex((tr) => tr.id === cur.id);
          if (oi < 0) oi = 0;
          const before = orig.slice(0, oi);
          const after = orig.slice(oi + 1);
          setState((p) => ({
            ...p,
            shuffle: false,
            original: null,
            queue: [...before, cur, ...after],
            index: before.length,
          }));
          await NativePlayer.replaceAround({ before: native(before), after: native(after) });
        }
      }),
    [guard, native],
  );

  useEffect(() => {
    setNowPlaying(state.index >= 0 ? (state.queue[state.index]?.id ?? null) : null, state.isPlaying);
  }, [state.index, state.queue, state.isPlaying]);

  const api = useMemo<PlayerApi>(
    () => ({
      ...state,
      current: state.index >= 0 ? (state.queue[state.index] ?? null) : null,
      playTracks,
      toggle,
      next,
      previous,
      seek,
      skipTo,
      playNext,
      addToQueue,
      removeAt,
      move,
      cycleRepeat,
      toggleShuffle,
    }),
    [
      state,
      playTracks,
      toggle,
      next,
      previous,
      seek,
      skipTo,
      playNext,
      addToQueue,
      removeAt,
      move,
      cycleRepeat,
      toggleShuffle,
    ],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function usePlayer() {
  const c = useContext(Ctx);
  if (!c) throw new Error('PlayerProvider manquant');
  return c;
}
