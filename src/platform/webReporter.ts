/**
 * Signalement de la lecture à Jellyfin pour le lecteur « web » (Windows et développement) :
 * titre en cours, progression, nombre d'écoutes. Même logique que PlaybackReporter.java sur Android.
 *
 * L'en-tête d'authentification part uniquement vers le serveur configuré, sans suivre de redirection.
 */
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
    if (this.currentId) this.post('/Sessions/Playing/Stopped', this.currentId, this.lastPosMs, false);
    this.currentId = id;
    this.lastPosMs = 0;
    this.lastProgress = Date.now();
    this.session = crypto.randomUUID();
    if (id) this.post('/Sessions/Playing', id, 0, paused);
  }

  /** Changement lecture/pause ou saut : signalé tout de suite. */
  state(positionMs: number, paused: boolean) {
    if (!this.currentId) return;
    this.lastPosMs = positionMs;
    this.lastProgress = Date.now();
    this.post('/Sessions/Playing/Progress', this.currentId, positionMs, paused);
  }

  /** Avancement régulier pendant la lecture (au plus toutes les 10 s). */
  tick(positionMs: number) {
    if (!this.currentId) return;
    this.lastPosMs = positionMs;
    if (Date.now() - this.lastProgress < PROGRESS_EVERY_MS) return;
    this.lastProgress = Date.now();
    this.post('/Sessions/Playing/Progress', this.currentId, positionMs, false);
  }

  stop() {
    if (this.currentId) this.post('/Sessions/Playing/Stopped', this.currentId, this.lastPosMs, false);
    this.currentId = null;
  }

  private post(path: string, itemId: string, positionMs: number, paused: boolean) {
    const { serverUrl, authHeader } = this.cfg;
    if (!serverUrl || !authHeader) return;
    void fetch(serverUrl + path, {
      method: 'POST',
      redirect: 'error',
      keepalive: true,
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ItemId: itemId,
        PositionTicks: Math.max(0, Math.round(positionMs)) * 10_000,
        IsPaused: paused,
        CanSeek: true,
        PlayMethod: 'DirectStream',
        PlaySessionId: this.session,
      }),
    }).catch(() => undefined);
  }
}
