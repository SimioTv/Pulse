import type { RecapPopup } from '../core/recap';
import { useSyncExternalStore } from 'react';
import type { Quality } from '../core/jellyfin/client';
import type { LangSetting } from '../i18n';
import { LANGS, t } from '../i18n';
import { vaultGet, vaultSet } from '../platform/vault';
import { recordChange, SHARED_SETTINGS } from './syncLedger';

export type LibraryView = 'list' | 'grid';

export interface Settings {
  /** Qualité en Wi-Fi. */
  quality: Quality;
  /** Qualité en données mobiles. */
  qualityMobile: Quality;
  /** Qualité des téléchargements. */
  downloadQuality: Quality;
  downloadWifiOnly: boolean;
  /** Garder aussi pochettes et paroles des titres téléchargés (quelques centaines de Ko par album). */
  downloadExtras: boolean;
  /** Minuterie : une fois le délai écoulé, laisser finir le titre en cours. */
  sleepFinishTrack: boolean;
  /** Lecture continue : à la fin de la file, enchaîner sur des titres similaires (mix instantané Jellyfin). */
  autoplay: boolean;
  /** Lecture d'avance contre les petites coupures (titres suivants gardés en mémoire). */
  aheadBuffer: boolean;
  /** … seulement en Wi-Fi (réseau non facturé à l'usage). */
  aheadWifiOnly: boolean;
  /** Fondu entre les titres, en secondes (0 = désactivé, par défaut). */
  crossfade: number;
  /** Proposer le récap du mois (et de l'année en janvier) à la première ouverture. */
  recapPopup: RecapPopup;
  /** Place maximale des téléchargements, en Go (0 = illimité). */
  downloadQuotaGb: number;
  normalize: boolean;
  resumeOnStart: boolean;
  /** Couleur d'accent « #RRGGBB », ou « wallpaper » (couleur du fond d'écran, Android 12+). */
  accent: string;
  dynamicColors: boolean;
  /** « auto » suit le mode clair / sombre du téléphone. */
  theme: 'auto' | 'clair' | 'nuit' | 'oled' | 'prune';
  /** Facteur de taille du texte : 0.9, 1, 1.1 ou 1.2. */
  textScale: number;
  corners: 'round' | 'soft' | 'sharp';
  reduceMotion: boolean;
  libraryView: LibraryView;
  /** Dans le lecteur : durée totale ou temps restant (comme YouTube). */
  timeDisplay: 'total' | 'remaining';
  librarySort: 'recent' | 'name';
  /** Langue de l'interface : celle du téléphone par défaut. */
  language: LangSetting;
  /** Mode voiture : « Ne pas déranger » pendant la conduite (Android, accès à donner dans le téléphone). */
  carQuiet: boolean;
}

const KEY = 'pulse.settings';
const DEFAULTS: Settings = {
  quality: 'original',
  qualityMobile: '320',
  downloadQuality: 'original',
  downloadWifiOnly: true,
  downloadExtras: true,
  sleepFinishTrack: true,
  autoplay: true,
  aheadBuffer: true,
  aheadWifiOnly: false,
  crossfade: 0,
  recapPopup: 'year',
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
  language: 'auto',
  carQuiet: false,
};

const QUALITIES = ['original', '320', '192', '128'];
/** Durées de fondu proposées (secondes ; 0 = désactivé). */
export const FADE_OPTIONS = [0, 3, 5, 8, 12];
/** Valeurs permises pour les réglages à choix fixe ; les autres sont vérifiés par leur type. */
const CHOICES: Partial<Record<keyof Settings, readonly string[]>> = {
  quality: QUALITIES,
  qualityMobile: QUALITIES,
  downloadQuality: QUALITIES,
  theme: ['auto', 'clair', 'nuit', 'oled', 'prune'],
  corners: ['round', 'soft', 'sharp'],
  libraryView: ['list', 'grid'],
  timeDisplay: ['total', 'remaining'],
  librarySort: ['recent', 'name'],
  recapPopup: ['month', 'year', 'never'],
  language: LANGS.map((l) => l.value),
};

/**
 * Ne garde d'un réglage enregistré que ce qui a le bon type (et une valeur permise) ;
 * le reste reprend sa valeur par défaut. Les clés inconnues sont ignorées.
 */
export function sanitizeSettings(stored: unknown): Settings {
  const out: Settings = { ...DEFAULTS };
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return out;
  const src = stored as Record<string, unknown>;
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const value = src[key];
    const fallback = DEFAULTS[key];
    if (typeof value !== typeof fallback) continue;
    if (typeof value === 'number' && !Number.isFinite(value)) continue;
    if (key === 'crossfade' && !FADE_OPTIONS.includes(value as number)) continue;
    const allowed = CHOICES[key];
    if (allowed && !allowed.includes(value as string)) continue;
    (out as unknown as Record<string, unknown>)[key] = value;
  }
  return out;
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : DEFAULTS;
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
  // Réglages communs : notés pour les autres appareils (synchronisation).
  for (const k of SHARED_SETTINGS) {
    if (k in patch && patch[k] !== prev[k]) recordChange(`s:${k}`, current[k]);
  }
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
  original: { label: t('quality.original'), hint: t('quality.originalHint') },
  '320': { label: t('quality.veryHigh'), hint: t('quality.hint', { kbps: 320, mb: t('quality.mb24') }) },
  '192': { label: t('quality.high'), hint: t('quality.hint', { kbps: 192, mb: t('quality.mb14') }) },
  '128': { label: t('quality.normal'), hint: t('quality.hint', { kbps: 128, mb: t('quality.mb10') }) },
};

export const QUOTA_OPTIONS = [0, 1, 2, 5, 10, 20, 50, 100];
export const quotaLabel = (gb: number) => (gb > 0 ? t('units.gb', { v: gb }) : t('quota.unlimited'));

/* ------------------------------------------------------------------ « Récents » de la bibliothèque */

// Pages ouvertes et épingles en disent long sur les goûts : rangées dans le coffre chiffré.
function readOpened(): Record<string, number> {
  const v = vaultGet<Record<string, number>>('opened');
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

export function markOpened(id: string) {
  const entries = Object.entries({ ...readOpened(), [id]: Date.now() })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 300);
  vaultSet('opened', Object.fromEntries(entries));
}

export function openedAt(id: string) {
  const at = readOpened()[id];
  return typeof at === 'number' ? at : 0;
}

/* ------------------------------------------------------------------ épingles */

const DEFAULT_PINS: string[] = ['liked'];
function readPins(): string[] {
  const v = vaultGet<string[]>('pins');
  return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : DEFAULT_PINS;
}
const pinSubs = new Set<() => void>();

export function togglePin(id: string) {
  setPin(id, !readPins().includes(id));
}

export function setPin(id: string, on: boolean) {
  const pins = readPins();
  if (pins.includes(id) === on) return;
  vaultSet('pins', on ? [...pins, id] : pins.filter((p) => p !== id));
  recordChange(`p:${id}`, on ? true : null);
  pinSubs.forEach((s) => s());
}

export function currentPins() {
  return readPins();
}

/** Valeur valide pour un réglage commun reçu d'un autre appareil (sinon undefined). */
export function validSharedSetting<K extends keyof Settings>(key: K, value: unknown): Settings[K] | undefined {
  const probe = sanitizeSettings({ [key]: value });
  return probe[key] === value ? probe[key] : undefined;
}

export function defaultSettings(): Settings {
  return DEFAULTS;
}

export function usePins() {
  return useSyncExternalStore((cb) => {
    pinSubs.add(cb);
    return () => pinSubs.delete(cb);
  }, readPins);
}

/* ------------------------------------------------------------------ playlists masquées */
// Playlists qu'on ne peut pas supprimer (fichiers .m3u du serveur, playlists d'un autre compte) : masquées
// seulement sur ce téléphone, jamais supprimées du serveur.

const NONE_HIDDEN: string[] = [];
function readHidden(): string[] {
  const v = vaultGet<string[]>('hiddenPlaylists');
  return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : NONE_HIDDEN;
}
const hiddenSubs = new Set<() => void>();

export function setPlaylistHidden(id: string, on: boolean) {
  const list = readHidden();
  if (list.includes(id) === on) return;
  vaultSet('hiddenPlaylists', on ? [...list, id] : list.filter((x) => x !== id));
  hiddenSubs.forEach((s) => s());
}

export function showHiddenPlaylists() {
  vaultSet('hiddenPlaylists', []);
  hiddenSubs.forEach((s) => s());
}

export function hiddenPlaylists(): string[] {
  return readHidden();
}

export function useHiddenPlaylists() {
  return useSyncExternalStore((cb) => {
    hiddenSubs.add(cb);
    return () => hiddenSubs.delete(cb);
  }, readHidden);
}
