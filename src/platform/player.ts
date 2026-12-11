import type { Lang } from '../i18n';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { RepeatMode, Track } from '../core/jellyfin/types';
import { t } from '../i18n';
import { WebReporter } from './webReporter';

export interface NativeQueueItem {
  id: string;
  url: string;
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  artworkUrl?: string;
  /** « application/x-mpegURL » pour un flux HLS transcodé. */
  mimeType?: string;
  playSessionId?: string;
  /** Clé du cache hors ligne si le titre est téléchargé. */
  cacheKey?: string;
  /** Gain de normalisation (dB). */
  gainDb?: number;
  /** Copie complète du titre, rendue par getState() pour restaurer la file. */
  track: Track;
}

export interface NativeState {
  isPlaying: boolean;
  playWhenReady: boolean;
  buffering: boolean;
  ended: boolean;
  index: number;
  mediaId: string | null;
  count: number;
  positionMs: number;
  bufferedMs: number;
  durationMs: number;
  repeat: RepeatMode;
  error?: string;
  sleepRemainingMs?: number;
  sleepEndOfTrack?: boolean;
}

export interface NativeFullState extends NativeState {
  items: Track[];
}

export interface NativePlayerPlugin {
  configure(opts: { serverUrl?: string; authHeader?: string; userId?: string; deviceId?: string }): Promise<void>;
  setQueue(opts: {
    items: NativeQueueItem[];
    startIndex: number;
    startPositionMs?: number;
    play?: boolean;
  }): Promise<void>;
  addItems(opts: { items: NativeQueueItem[]; index?: number }): Promise<void>;
  replaceAround(opts: { before: NativeQueueItem[]; after: NativeQueueItem[] }): Promise<void>;
  removeItem(opts: { index: number }): Promise<void>;
  moveItem(opts: { from: number; to: number }): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  seekTo(opts: { positionMs: number }): Promise<void>;
  /** `play: false` change de titre sans lancer la lecture (défaut : lecture). */
  skipTo(opts: { index: number; play?: boolean }): Promise<void>;
  setRepeatMode(opts: { mode: RepeatMode }): Promise<void>;
  stop(): Promise<void>;
  getState(): Promise<NativeFullState>;
  setOptions(opts: {
    normalize?: boolean;
    streamQuality?: string;
    language?: Lang;
    fadeSeconds?: number;
  }): Promise<void>;
  setSleepTimer(opts: { minutes?: number; endOfTrack?: boolean; finishTrack?: boolean }): Promise<void>;
  openEqualizer(): Promise<void>;
  /** Volume de Pulse (0 à 1), Windows seulement : sur le téléphone, ce sont les touches de volume. */
  setVolume?(opts: { value: number }): Promise<void>;
  addListener(event: 'state', cb: (s: NativeState) => void): Promise<PluginListenerHandle>;
}

/**
 * Lecteur « web » : celui de Pulse pour Windows (WebView2) et du développement (`npm run dev`).
 * Sur le téléphone, c'est le service natif Media3 qui joue la musique.
 * Touches multimédia du clavier et panneau de lecture de Windows : via la Media Session du navigateur.
 */
class NativePlayerWeb implements NativePlayerPlugin {
  private audio = new Audio();
  private items: NativeQueueItem[] = [];
  private index = -1;
  private repeat: RepeatMode = 'off';
  private listeners = new Set<(s: NativeState) => void>();
  private reporter = new WebReporter();
  private normalize = true;
  private userVolume = 1;
  private retried = false;
  private error: string | undefined;

  constructor() {
    this.audio.preload = 'auto';
    const emit = () => this.emit();
    for (const ev of ['play', 'pause', 'timeupdate', 'waiting', 'playing', 'durationchange', 'loadstart']) {
      this.audio.addEventListener(ev, emit);
    }
    const posMs = () => Math.round(this.audio.currentTime * 1000);
    this.audio.addEventListener('play', () => this.reporter.state(posMs(), false));
    this.audio.addEventListener('pause', () => {
      if (!this.audio.ended) this.reporter.state(posMs(), true);
    });
    this.audio.addEventListener('seeked', () => this.reporter.state(posMs(), this.audio.paused));
    this.audio.addEventListener('timeupdate', () => {
      if (!this.audio.paused) {
        const d = this.audio.duration;
        this.reporter.tick(posMs(), Number.isFinite(d) ? Math.round(d * 1000) : 0);
      }
      this.updatePosition();
    });
    this.setupMediaSession();
    // Fichier illisible par Windows (format d'origine non pris en charge) : une seule relance en MP3 transcodé,
    // à la même position. Sinon, l'erreur est remontée à l'interface au lieu de rester muet.
    this.audio.addEventListener('error', () => {
      const item = this.items[this.index];
      const code = this.audio.error?.code ?? 0;
      if (item && !this.retried && code !== 1) {
        this.retried = true;
        const pos = this.audio.currentTime;
        const u = new URL(item.url);
        u.searchParams.set('Container', 'mp3');
        u.searchParams.set('MaxStreamingBitrate', '320000');
        this.audio.src = u.toString();
        this.audio.currentTime = pos;
        void this.audio.play().catch(() => undefined);
        return;
      }
      this.error = code === 4 ? 'format' : code === 2 ? 'network' : code === 3 ? 'decode' : 'unknown';
      this.emit();
    });
    this.audio.addEventListener('playing', () => {
      if (this.error) {
        this.error = undefined;
        this.emit();
      }
    });
    this.audio.addEventListener('ended', () => {
      if (this.sleepEnd) {
        this.sleepEnd = false;
        if (this.index < this.items.length - 1) this.load(this.index + 1, false);
        return;
      }
      if (this.repeat === 'one') {
        this.reporter.replay();
        this.audio.currentTime = 0;
        void this.audio.play();
      } else if (this.index < this.items.length - 1) {
        this.load(this.index + 1, true);
      } else if (this.repeat === 'all' && this.items.length) {
        this.load(0, true);
      } else {
        this.reporter.stop();
        this.emit(true);
      }
    });
  }

  /** Commandes du clavier, du casque et du panneau de lecture de Windows. */
  private setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const on = (action: MediaSessionAction, fn: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(action, fn);
      } catch {
        /* action non prise en charge */
      }
    };
    on('play', () => void this.play());
    on('pause', () => void this.pause());
    on('stop', () => void this.pause());
    on('nexttrack', () => void this.next());
    on('previoustrack', () => void this.previous());
    on('seekto', (d) => {
      if (d.seekTime !== undefined) void this.seekTo({ positionMs: d.seekTime * 1000 });
    });
    on('seekbackward', (d) => void this.seekTo({ positionMs: (this.audio.currentTime - (d.seekOffset ?? 10)) * 1000 }));
    on('seekforward', (d) => void this.seekTo({ positionMs: (this.audio.currentTime + (d.seekOffset ?? 10)) * 1000 }));
  }

  private updatePosition() {
    if (!('mediaSession' in navigator)) return;
    const a = this.audio;
    navigator.mediaSession.playbackState = this.index < 0 ? 'none' : a.paused ? 'paused' : 'playing';
    if (!Number.isFinite(a.duration) || a.duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: a.duration,
        position: Math.min(a.currentTime, a.duration),
        playbackRate: a.playbackRate || 1,
      });
    } catch {
      /* position incohérente pendant un changement de titre */
    }
  }

  /** Normalisation du volume : on n'applique que les gains négatifs (pas de saturation). */
  private applyGain() {
    const g = this.items[this.index]?.gainDb;
    const gain = this.normalize && g !== undefined && g < 0 ? Math.max(0.05, Math.pow(10, g / 20)) : 1;
    this.audio.volume = Math.min(1, Math.max(0, this.userVolume * gain));
  }

  private load(i: number, play: boolean, pos = 0) {
    this.index = i;
    const item = this.items[i];
    if (!item) return;
    this.retried = false;
    this.error = undefined;
    this.audio.src = item.url;
    this.audio.currentTime = pos / 1000;
    this.applyGain();
    this.reporter.track(item.id, !play);
    if (play) void this.audio.play().catch(() => undefined);
    this.updateMediaSession();
    this.emit();
  }

  private updateMediaSession() {
    const item = this.items[this.index];
    if (!item || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.title,
      artist: item.artist,
      album: item.album,
      artwork: item.artworkUrl ? [{ src: item.artworkUrl, sizes: '512x512' }] : [],
    });
  }

  private snapshot(ended = false): NativeState {
    const a = this.audio;
    return {
      isPlaying: !a.paused && !a.ended,
      playWhenReady: !a.paused,
      buffering: a.readyState < 3 && !a.paused,
      ended,
      index: this.index,
      mediaId: this.items[this.index]?.id ?? null,
      count: this.items.length,
      positionMs: Math.round(a.currentTime * 1000),
      bufferedMs: 0,
      durationMs: Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0,
      repeat: this.repeat,
      error: this.error,
      sleepRemainingMs: this.sleepEnds ? Math.max(0, this.sleepEnds - Date.now()) : 0,
      sleepEndOfTrack: this.sleepEnd,
    };
  }

  private emit(ended = false) {
    const s = this.snapshot(ended);
    this.listeners.forEach((cb) => cb(s));
  }

  async configure(opts: { serverUrl?: string; authHeader?: string }) {
    this.reporter.configure(opts);
  }
  async setQueue({
    items,
    startIndex,
    startPositionMs,
    play,
  }: {
    items: NativeQueueItem[];
    startIndex: number;
    startPositionMs?: number;
    play?: boolean;
  }) {
    this.items = items;
    if (!items.length) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.index = -1;
      this.reporter.stop();
      this.updatePosition();
      this.emit();
      return;
    }
    this.load(Math.min(startIndex, items.length - 1), play ?? true, startPositionMs ?? 0);
  }
  async addItems({ items, index }: { items: NativeQueueItem[]; index?: number }) {
    const wasEmpty = this.items.length === 0;
    if (index === undefined || index >= this.items.length) this.items.push(...items);
    else {
      this.items.splice(index, 0, ...items);
      if (index <= this.index) this.index += items.length;
    }
    if (wasEmpty) this.load(0, true);
    else this.emit();
  }
  async replaceAround({ before, after }: { before: NativeQueueItem[]; after: NativeQueueItem[] }) {
    const cur = this.items[this.index];
    if (!cur) return;
    this.items = [...before, cur, ...after];
    this.index = before.length;
    this.emit();
  }
  async removeItem({ index }: { index: number }) {
    if (index === this.index) {
      this.items.splice(index, 1);
      if (this.items.length) this.load(Math.min(index, this.items.length - 1), !this.audio.paused);
      else await this.setQueue({ items: [], startIndex: 0 });
      return;
    }
    this.items.splice(index, 1);
    if (index < this.index) this.index--;
    this.emit();
  }
  async moveItem({ from, to }: { from: number; to: number }) {
    const [it] = this.items.splice(from, 1);
    this.items.splice(to, 0, it);
    if (this.index === from) this.index = to;
    else if (from < this.index && to >= this.index) this.index--;
    else if (from > this.index && to <= this.index) this.index++;
    this.emit();
  }
  async play() {
    await this.audio.play().catch(() => undefined);
  }
  async pause() {
    this.audio.pause();
  }
  async next() {
    if (this.index < this.items.length - 1) this.load(this.index + 1, true);
    else if (this.repeat === 'all' && this.items.length) this.load(0, true);
  }
  async previous() {
    if (this.audio.currentTime > 3 || this.index <= 0) this.audio.currentTime = 0;
    else this.load(this.index - 1, true);
  }
  async seekTo({ positionMs }: { positionMs: number }) {
    this.audio.currentTime = positionMs / 1000;
  }
  async skipTo({ index, play = true }: { index: number; play?: boolean }) {
    this.load(index, play);
  }
  async setRepeatMode({ mode }: { mode: RepeatMode }) {
    this.repeat = mode;
    this.emit();
  }
  async stop() {
    await this.setQueue({ items: [], startIndex: 0 });
  }
  private sleepEnds = 0;
  private sleepEnd = false;
  private sleepTimer: ReturnType<typeof setTimeout> | undefined;
  async setOptions(opts: { normalize?: boolean }) {
    if (opts.normalize !== undefined) {
      this.normalize = opts.normalize;
      this.applyGain();
    }
  }
  async setSleepTimer({
    minutes,
    endOfTrack,
    finishTrack,
  }: {
    minutes?: number;
    endOfTrack?: boolean;
    finishTrack?: boolean;
  }) {
    clearTimeout(this.sleepTimer);
    this.sleepEnds = 0;
    this.sleepEnd = !!endOfTrack;
    if (minutes && minutes > 0) {
      this.sleepEnds = Date.now() + minutes * 60000;
      this.sleepTimer = setTimeout(() => {
        this.sleepEnds = 0;
        const left = this.audio.duration - this.audio.currentTime;
        if (finishTrack && !this.audio.paused && left > 1 && left <= 600) {
          // Délai écoulé : on laisse finir le titre en cours.
          this.sleepEnd = true;
          this.emit();
          return;
        }
        this.audio.pause();
      }, minutes * 60000);
    }
    this.emit();
  }
  async setVolume({ value }: { value: number }) {
    this.userVolume = Math.min(1, Math.max(0, value));
    this.applyGain();
    this.reporter.volume(this.userVolume);
  }
  async openEqualizer() {
    throw new Error(t('player.eqPhoneOnly'));
  }
  async getState(): Promise<NativeFullState> {
    return { ...this.snapshot(), items: this.items.map((i) => i.track) };
  }
  async addListener(_event: 'state', cb: (s: NativeState) => void): Promise<PluginListenerHandle> {
    this.listeners.add(cb);
    return { remove: async () => void this.listeners.delete(cb) };
  }
}

export const NativePlayer = registerPlugin<NativePlayerPlugin>('NativePlayer', {
  web: () => new NativePlayerWeb(),
});
