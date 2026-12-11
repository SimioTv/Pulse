/**
 * Quand une écoute compte (récap, historique et nombre d'écoutes Jellyfin) : temps réellement écouté
 * d'au moins la moitié du titre ou 4 minutes, et au moins 30 s ; un titre de moins de 30 s compte
 * presque en entier (90 %). Durée inconnue : 4 minutes.
 * Même règle côté Android : PlaybackReporter.thresholdMs.
 */
export const LISTEN_MIN_MS = 30_000;
export const LISTEN_MAX_MS = 240_000;

export function listenThresholdMs(durationMs: number) {
  if (!(durationMs > 0)) return LISTEN_MAX_MS;
  return Math.max(
    Math.min(LISTEN_MIN_MS, Math.floor((durationMs * 9) / 10)),
    Math.min(LISTEN_MAX_MS, Math.floor(durationMs / 2)),
  );
}
