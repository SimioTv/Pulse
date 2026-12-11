/**
 * Pulse pour Windows (Tauri) : l'interface est la même que sur Android, servie localement par la
 * coquille Tauri. Celle-ci n'expose que trois commandes (le coffre) ; tout le reste passe par les
 * replis « web » des modules de src/platform.
 */
interface TauriWindow {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  isMaximized(): Promise<boolean>;
  onResized(cb: () => void): Promise<() => void>;
}

interface TauriGlobal {
  core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> };
  window?: { getCurrentWindow(): TauriWindow };
}

function tauri(): TauriGlobal | undefined {
  return (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;
}

/** Vrai dans l'application Windows. */
export function isDesktop(): boolean {
  return typeof window !== 'undefined' && !!tauri()?.core?.invoke;
}

export function invoke<T>(
  cmd: 'secure_get' | 'secure_set' | 'secure_remove' | 'device_name',
  args: Record<string, unknown>,
) {
  const t = tauri();
  if (!t) return Promise.reject(new Error('Tauri indisponible'));
  return t.core.invoke<T>(cmd, args);
}

/**
 * Boutons de la fenêtre (Pulse dessine sa propre barre du haut, comme Spotify).
 * Seules ces actions sont autorisées par windows/capabilities/main.json.
 */
export function appWindow(): TauriWindow | null {
  return tauri()?.window?.getCurrentWindow() ?? null;
}
