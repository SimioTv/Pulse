/** Retour haptique léger (si l'appareil le permet). */
export function vibrate(ms = 8) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ignore */
  }
}
