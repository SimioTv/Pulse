import { useSyncExternalStore } from 'react';
import type { Quality } from '../core/jellyfin/client';

export type LibraryView = 'list' | 'grid';

export interface Settings {
  /** Qualité en Wi-Fi. */
  quality: Quality;
  /** Qualité en données mobiles. */
  qualityMobile: Quality;
  /** Qualité des téléchargements. */
  downloadQuality: Quality;
  downloadWifiOnly: boolean;
  /** Place maximale des téléchargements, en Go (0 = illimité). */
  downloadQuotaGb: number;
  normalize: boolean;
  resumeOnStart: boolean;
  accent: string;
  dynamicColors: boolean;
  theme: 'nuit' | 'oled' | 'prune';
  /** Facteur de taille du texte : 0.9, 1, 1.1 ou 1.2. */
  textScale: number;
  corners: 'round' | 'soft' | 'sharp';
  reduceMotion: boolean;
  libraryView: LibraryView;
  /** Dans le lecteur : durée totale ou temps restant (comme YouTube). */
  timeDisplay: 'total' | 'remaining';
  librarySort: 'recent' | 'name';
}

const KEY = 'pulse.settings';
const DEFAULTS: Settings = {
  quality: 'original',
  qualityMobile: '320',
  downloadQuality: 'original',
  downloadWifiOnly: true,
  downloadQuotaGb: 0,
  normalize: true,
  resumeOnStart: true,
  accent: '#FF4D5A',
  dynamicColors: true,
  theme: 'nuit',
  textScale: 1,
  corners: 'soft',
  reduceMotion: false,
  libraryView: 'list',
  timeDisplay: 'total',
  librarySort: 'recent',
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let current = load();
const subs = new Set<() => void>();
const listeners = new Set<(s: Settings, prev: Settings) => void>();

export function getSettings() {
  return current;
}

export function updateSettings(patch: Partial<Settings>) {
  const prev = current;
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* ignore */
  }
  subs.forEach((s) => s());
  listeners.forEach((l) => l(current, prev));
}

/** Réagit aux changements (ex. transmettre une option au lecteur natif). */
export function onSettingsChange(fn: (s: Settings, prev: Settings) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useSettings() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => current,
  );
}

export const QUALITY_LABELS: Record<Quality, { label: string; hint: string }> = {
  original: { label: 'Originale', hint: 'Fichier d’origine (FLAC, MP3…) quand le téléphone sait le lire' },
  '320': { label: 'Très haute', hint: 'MP3 320 kb/s · ~2,4 Mo/min' },
  '192': { label: 'Haute', hint: 'MP3 192 kb/s · ~1,4 Mo/min' },
  '128': { label: 'Normale', hint: 'MP3 128 kb/s · ~1 Mo/min' },
};

export const QUOTA_OPTIONS = [0, 1, 2, 5, 10, 20, 50, 100];
export const quotaLabel = (gb: number) => (gb > 0 ? `${gb} Go` : 'Illimité');

/* ------------------------------------------------------------------ « Récents » de la bibliothèque */

const OPENED_KEY = 'pulse.opened';
let opened: Record<string, number> = (() => {
  try {
    return JSON.parse(localStorage.getItem(OPENED_KEY) ?? '{}');
  } catch {
    return {};
  }
})();

export function markOpened(id: string) {
  opened = { ...opened, [id]: Date.now() };
  const entries = Object.entries(opened)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 300);
  opened = Object.fromEntries(entries);
  try {
    localStorage.setItem(OPENED_KEY, JSON.stringify(opened));
  } catch {
    /* ignore */
  }
}

export function openedAt(id: string) {
  return opened[id] ?? 0;
}

/* ------------------------------------------------------------------ épingles */

const PIN_KEY = 'pulse.pins';
let pins: string[] = (() => {
  try {
    return JSON.parse(localStorage.getItem(PIN_KEY) ?? '["liked"]');
  } catch {
    return ['liked'];
  }
})();
const pinSubs = new Set<() => void>();

export function togglePin(id: string) {
  pins = pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
  try {
    localStorage.setItem(PIN_KEY, JSON.stringify(pins));
  } catch {
    /* ignore */
  }
  pinSubs.forEach((s) => s());
}

export function usePins() {
  return useSyncExternalStore(
    (cb) => {
      pinSubs.add(cb);
      return () => pinSubs.delete(cb);
    },
    () => pins,
  );
}
