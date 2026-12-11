/**
 * Signalement de la lecture à Jellyfin pour le lecteur « web » (Windows et développement) :
 * titre en cours, progression, nombre d'écoutes. Même logique que PlaybackReporter.java sur Android.
 *
 * L'en-tête d'authentification part uniquement vers le serveur configuré, sans suivre de redirection.
 *
 * Une écoute ne compte qu'une fois le titre vraiment écouté (voir src/core/listen.ts) : avant le seuil,
 * seulement des « Progress » sans position ; le « Playing » qui compte l'écoute part au seuil ; un titre passé
 * avant est clos avec une position nulle, que Jellyfin ne compte pas.
 */
import { listenThresholdMs } from '../core/listen';

const PROGRESS_EVERY_MS = 10_000;

export interface ReporterConfig {
  serverUrl?: string;
  authHeader?: string;
}

export class WebReporter {
  private cfg: ReporterConfig = {};
  private currentId: string | null = null;
  private session = '';
  private lastPosMs = 0;
  private lastProgress = 0;
  private playedMs = 0;
  private counted = false;
  private paused = true;
  private volumePct = 100;
  private volumeTimer: ReturnType<typeof setTimeout> | undefined;

  configure(cfg: ReporterConfig) {
    if (!cfg.serverUrl || !cfg.authHeader) {
      this.stop();
      this.cfg = {};
      return;
    }
    let origin: string;
    try {
      const u = new URL(cfg.serverUrl);
      if (u.protocol !== 'https:') return; // HTTPS uniquement, comme le reste de l'app.
      origin = u.origin + u.pathname.replace(/\/+$/, '');
    } catch {
      return;
    }
    this.cfg = { serverUrl: origin, authHeader: cfg.authHeader };
  }

  /** Nouveau titre (ou plus rien) : clôt le précédent, ouvre le suivant. */
  track(id: string | null, paused: boolean) {
    if (id === this.currentId) return;
    this.open(id, paused);
  }

  /** Même titre rejoué (répétition) : nouvelle écoute. */
  replay() {
    if (this.currentId) this.open(this.currentId, false);
  }

  private open(id: string | null, paused: boolean) {
    this.paused = paused;
    this.close();
    this.currentId = id;
    this.lastPosMs = 0;
    this.playedMs = 0;
    this.counted = false;
    this.lastProgress = Date.now();
    this.session = crypto.randomUUID();
    if (id) this.post('/Sessions/Playing/Progress', id, null, paused);
  }

  private close() {
    if (!this.currentId) return;
    this.post('/Sessions/Playing/Stopped', this.currentId, this.counted ? this.lastPosMs : 0, false);
  }

  private progress(paused: boolean) {
    if (this.currentId)
      this.post('/Sessions/Playing/Progress', this.currentId, this.counted ? this.lastPosMs : null, paused);
  }

  /** Volume de Pulse (0 à 1) : signalé à Jellyfin, pour que la télécommande l'affiche. */
  volume(v: number) {
    const pct = Math.round(Math.min(1, Math.max(0, v)) * 100);
    if (pct === this.volumePct) return;
    this.volumePct = pct;
    clearTimeout(this.volumeTimer);
    this.volumeTimer = setTimeout(() => this.progress(this.paused), 400);
  }

  /** Changement lecture/pause ou saut : signalé tout de suite. */
  state(positionMs: number, paused: boolean) {
    if (!this.currentId) return;
    this.paused = paused;
    this.lastPosMs = positionMs;
    this.lastProgress = Date.now();
    this.progress(paused);
  }

  /** Avancement régulier pendant la lecture : temps écouté, seuil de l'écoute, progression toutes les 10 s. */
  tick(positionMs: number, durationMs: number) {
    if (!this.currentId) return;
    const delta = positionMs - this.lastPosMs;
    if (delta > 0 && delta < 5000) this.playedMs += delta;
    this.lastPosMs = positionMs;
    this.paused = false;
    if (!this.counted && this.playedMs >= listenThresholdMs(durationMs)) {
      this.counted = true;
      this.lastProgress = Date.now();
      this.post('/Sessions/Playing', this.currentId, positionMs, false);
      return;
    }
    if (Date.now() - this.lastProgress < PROGRESS_EVERY_MS) return;
    this.lastProgress = Date.now();
    this.progress(false);
  }

  stop() {
    this.close();
    this.currentId = null;
  }

  /** positionMs nulle : envoyé sans position (rien n'est compté ni marqué comme écouté). */
  private post(path: string, itemId: string, positionMs: number | null, paused: boolean) {
    const { serverUrl, authHeader } = this.cfg;
    if (!serverUrl || !authHeader) return;
    void fetch(serverUrl + path, {
      method: 'POST',
      redirect: 'error',
      keepalive: true,
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ItemId: itemId,
        ...(positionMs === null ? {} : { PositionTicks: Math.max(0, Math.round(positionMs)) * 10_000 }),
        IsPaused: paused,
        VolumeLevel: this.volumePct,
        IsMuted: this.volumePct === 0,
        CanSeek: true,
        PlayMethod: 'DirectStream',
        PlaySessionId: this.session,
      }),
    }).catch(() => undefined);
  }
}
