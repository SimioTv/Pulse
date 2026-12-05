/**
 * Pulse pour Windows (Tauri) : l'interface est la même que sur Android, servie localement par la
 * coquille Tauri. Celle-ci n'expose que trois commandes (le coffre) ; tout le reste passe par les
 * replis « web » des modules de src/platform.
 */
interface TauriGlobal {
  core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> };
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
