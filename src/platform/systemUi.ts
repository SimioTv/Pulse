import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, type PluginListenerHandle } from '@capacitor/core';
import { useSyncExternalStore } from 'react';

/**
 * Ce que le téléphone dit de son apparence : mode sombre, et couleurs du fond d'écran (Material You, Android 12+).
 * Côté natif : PulseSystemPlugin. Dans un navigateur : la préférence `prefers-color-scheme`.
 */
export interface SystemInfo {
  dark: boolean;
  /** Couleur d'accent tirée du fond d'écran, pour un thème sombre. */
  accentDark?: string;
  /** Même couleur, plus soutenue, pour le thème clair. */
  accentLight?: string;
}

interface PulseSystemPlugin {
  getInfo(): Promise<SystemInfo>;
  setWindowColor(opts: { color: string }): Promise<void>;
  addListener(event: 'change', cb: (info: SystemInfo) => void): Promise<PluginListenerHandle>;
}

const media =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : undefined;

class PulseSystemWeb implements PulseSystemPlugin {
  async getInfo(): Promise<SystemInfo> {
    return { dark: media ? media.matches : true };
  }
  async setWindowColor() {}
  async addListener(_e: 'change', cb: (info: SystemInfo) => void): Promise<PluginListenerHandle> {
    const fn = (e: MediaQueryListEvent) => cb({ dark: e.matches });
    media?.addEventListener('change', fn);
    return { remove: async () => media?.removeEventListener('change', fn) };
  }
}

const PulseSystem = registerPlugin<PulseSystemPlugin>('PulseSystem', { web: () => new PulseSystemWeb() });

let info: SystemInfo = { dark: media ? media.matches : true };
const subs = new Set<() => void>();

function set(next: SystemInfo) {
  if (next.dark === info.dark && next.accentDark === info.accentDark && next.accentLight === info.accentLight) {
    return;
  }
  info = next;
  subs.forEach((s) => s());
}

export function getSystemInfo() {
  return info;
}

export function onSystemChange(fn: () => void) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export function useSystemInfo() {
  return useSyncExternalStore(onSystemChange, getSystemInfo);
}

/** Relit l'apparence du téléphone (au démarrage et au retour dans l'app). */
export async function refreshSystemInfo() {
  try {
    set(await PulseSystem.getInfo());
  } catch {
    /* module natif absent : on garde la valeur actuelle */
  }
}

export function initSystemUi() {
  void refreshSystemInfo();
  void PulseSystem.addListener('change', set).catch(() => undefined);
}

/** Icônes des barres système (heure, batterie, navigation) et fond de la fenêtre, selon le thème. */
export function applySystemBars(light: boolean, background: string) {
  if (!Capacitor.isNativePlatform()) return;
  SystemBars.setStyle({ style: light ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => undefined);
  PulseSystem.setWindowColor({ color: background }).catch(() => undefined);
}
