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
  keepScreenOn(opts: { on: boolean }): Promise<void>;
  setWindowBrightness(opts: { value: number }): Promise<void>;
  focusAccess(): Promise<{ granted: boolean }>;
  openFocusSettings(): Promise<void>;
  carFocus(opts: { on: boolean }): Promise<{ granted: boolean }>;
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
  // Navigateur : verrou d'écran standard (rendu automatiquement quand la page est masquée).
  // Une seule demande à la fois ; l'état voulu est relu à la fin, pour ne jamais garder un verrou en trop.
  private lock: { release(): Promise<void> } | null = null;
  private want = false;
  private busy = false;
  async setWindowBrightness() {
    /* pas d'équivalent sur Windows ni dans le navigateur : le voile sombre de l'interface suffit */
  }
  async focusAccess() {
    return { granted: false };
  }
  async openFocusSettings() {}
  async carFocus() {
    return { granted: false };
  }
  async keepScreenOn({ on }: { on: boolean }) {
    this.want = on;
    if (this.busy) return;
    this.busy = true;
    const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
    try {
      while (this.want !== !!this.lock) {
        if (this.want) {
          if (!nav.wakeLock) break;
          const lock = await nav.wakeLock.request('screen').catch(() => null);
          if (!lock) break;
          this.lock = lock;
        } else {
          const lock = this.lock;
          this.lock = null;
          await lock?.release().catch(() => undefined);
        }
      }
    } finally {
      this.busy = false;
    }
  }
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

/** Garde l'écran allumé tant que Pulse est affiché (mode voiture). */
/** Luminosité de la fenêtre de Pulse (0.01 à 1) ; valeur négative : celle du téléphone. Android seulement. */
export function setWindowBrightness(value: number) {
  void PulseSystem.setWindowBrightness({ value }).catch(() => undefined);
}

export function keepScreenOn(on: boolean) {
  void PulseSystem.keepScreenOn({ on }).catch(() => undefined);
}

/** Mode voiture : « Ne pas déranger » (Android). Sans l'accès donné par l'utilisateur, ne fait rien. */
export function setCarFocus(on: boolean) {
  void PulseSystem.carFocus({ on }).catch(() => undefined);
}

export function focusAccess(): Promise<boolean> {
  return PulseSystem.focusAccess()
    .then((r) => r.granted)
    .catch(() => false);
}

export function openFocusSettings() {
  void PulseSystem.openFocusSettings().catch(() => undefined);
}
