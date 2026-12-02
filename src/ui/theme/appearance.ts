import type { Settings } from '../../state/settings';
import { t } from '../../i18n';

/**
 * Applique les réglages d'apparence en modifiant uniquement les jetons de design (tokens.css).
 * Les composants n'ont jamais de couleur « en dur » : tout passe par ces variables.
 */

/** Thèmes réels (jeu de couleurs appliqué). */
export type ThemeId = 'clair' | 'nuit' | 'oled' | 'prune';
/** Choix de l'utilisateur : un thème, ou « auto » (suit le mode clair / sombre du téléphone). */
export type ThemeChoice = 'auto' | ThemeId;
export type Corners = 'round' | 'soft' | 'sharp';

export interface ThemeInfo {
  id: ThemeChoice;
  name: string;
  hint: string;
  bg: string;
  surface: string;
}

export const THEMES: ThemeInfo[] = [
  { id: 'auto', name: t('theme.auto'), hint: t('theme.autoHint'), bg: '#141a24', surface: '#f7f5f8' },
  { id: 'clair', name: t('theme.clair'), hint: t('theme.clairHint'), bg: '#f7f5f8', surface: '#ebe6ee' },
  { id: 'nuit', name: t('theme.nuit'), hint: t('theme.nuitHint'), bg: '#141a24', surface: '#212a3a' },
  { id: 'oled', name: 'OLED', hint: t('theme.oledHint'), bg: '#000000', surface: '#141922' },
  { id: 'prune', name: t('theme.prune'), hint: t('theme.pruneHint'), bg: '#1a1020', surface: '#2c1c36' },
];

/** Valeur spéciale d'accent : la couleur du fond d'écran (Material You, Android 12+). */
export const WALLPAPER_ACCENT = 'wallpaper';
const DEFAULT_ACCENT = '#FF4D5A';

export interface SystemColors {
  dark: boolean;
  accentDark?: string;
  accentLight?: string;
}

/** Thème réellement affiché : « auto » devient Clair ou Nuit selon le téléphone. */
export function resolveTheme(choice: string, systemDark: boolean): ThemeId {
  if (choice === 'auto') return systemDark ? 'nuit' : 'clair';
  return (['clair', 'nuit', 'oled', 'prune'] as const).find((id) => id === choice) ?? 'nuit';
}

export function themeInfo(id: ThemeId) {
  return THEMES.find((th) => th.id === id) ?? THEMES[2];
}

export const isLightTheme = (id: ThemeId) => id === 'clair';

/** Couleur d'accent effective : celle choisie, ou celle du fond d'écran (repli : Rouge Corail). */
export function resolveAccent(accent: string, light: boolean, sys: SystemColors) {
  if (accent !== WALLPAPER_ACCENT) return /^#[0-9a-f]{6}$/i.test(accent) ? accent : DEFAULT_ACCENT;
  return (light ? sys.accentLight : sys.accentDark) ?? DEFAULT_ACCENT;
}

export const BRAND_ACCENTS = [
  { name: t('accent.coral'), value: '#FF4D5A' },
  { name: t('accent.peach'), value: '#FF8552' },
  { name: t('accent.raspberry'), value: '#E0507F' },
  { name: t('accent.lilac'), value: '#B98BFF' },
  { name: t('accent.lagoon'), value: '#2EC4D6' },
  { name: t('accent.mint'), value: '#3DD68C' },
];

export const CORNER_SCALE: Record<Corners, number> = { round: 1.35, soft: 1, sharp: 0.35 };
export const TEXT_SCALES = [0.9, 1, 1.1, 1.2];

/* ------------------------------------------------------------ calculs de contraste (WCAG 2.1) */

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]) {
  return (
    '#' +
    [r, g, b]
      .map((v) =>
        Math.round(Math.max(0, Math.min(255, v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function luminance(hex: string) {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Ajuste la couleur jusqu'à atteindre le contraste demandé sur le fond (texte lisible) :
 * éclaircie sur un fond sombre, assombrie sur un fond clair.
 */
export function ensureContrast(color: string, background: string, target = 4.5) {
  const darken = luminance(background) > 0.4;
  let rgb = parseHex(color);
  for (let i = 0; i < 24 && contrast(toHex(rgb), background) < target; i++) {
    rgb = rgb.map((v) => (darken ? v * 0.9 : v + (255 - v) * 0.12)) as [number, number, number];
  }
  return toHex(rgb);
}

/** Texte posé sur l'accent : Bleu Nuit ou blanc, selon le meilleur contraste. */
export function onColor(color: string) {
  return contrast(color, '#141a24') >= contrast(color, '#ffffff') ? '#141a24' : '#ffffff';
}

/* ------------------------------------------------------------ application */

/** Applique les réglages ; renvoie le thème affiché (pour les barres système). */
export function applyAppearance(s: Settings, sys: SystemColors) {
  const root = document.documentElement;
  const id = resolveTheme(s.theme, sys.dark);
  const theme = themeInfo(id);
  const light = isLightTheme(id);
  const accent = resolveAccent(s.accent, light, sys);
  root.dataset.theme = id;
  root.dataset.scheme = light ? 'light' : 'dark';
  root.dataset.motion = s.reduceMotion ? 'reduced' : 'full';
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-text', ensureContrast(accent, theme.bg));
  // Texte coloré dans le lecteur, qui reste sombre même en thème clair.
  root.style.setProperty('--accent-text-dark', ensureContrast(accent, '#141a24'));
  root.style.setProperty('--on-accent', onColor(accent));
  root.style.setProperty('--fs', String(s.textScale));
  root.style.setProperty('--radius-k', String(CORNER_SCALE[s.corners] ?? 1));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', light ? 'light' : 'dark');
  return { id, light, bg: theme.bg };
}
