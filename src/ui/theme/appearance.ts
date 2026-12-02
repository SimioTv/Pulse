import type { Settings } from '../../state/settings';
import { t } from '../../i18n';

/**
 * Applique les réglages d'apparence en modifiant uniquement les jetons de design (tokens.css).
 * Les composants n'ont jamais de couleur « en dur » : tout passe par ces variables.
 */

export type ThemeId = 'nuit' | 'oled' | 'prune';
export type Corners = 'round' | 'soft' | 'sharp';

export const THEMES: { id: ThemeId; name: string; hint: string; bg: string; surface: string }[] = [
  { id: 'nuit', name: t('theme.nuit'), hint: t('theme.nuitHint'), bg: '#141a24', surface: '#212a3a' },
  { id: 'oled', name: 'OLED', hint: t('theme.oledHint'), bg: '#000000', surface: '#141922' },
  { id: 'prune', name: t('theme.prune'), hint: t('theme.pruneHint'), bg: '#1a1020', surface: '#2c1c36' },
];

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

/** Éclaircit la couleur jusqu'à atteindre le contraste demandé sur le fond (texte lisible). */
export function ensureContrast(color: string, background: string, target = 4.5) {
  let rgb = parseHex(color);
  for (let i = 0; i < 20 && contrast(toHex(rgb), background) < target; i++) {
    rgb = rgb.map((v) => v + (255 - v) * 0.12) as [number, number, number];
  }
  return toHex(rgb);
}

/** Texte posé sur l'accent : Bleu Nuit ou blanc, selon le meilleur contraste. */
export function onColor(color: string) {
  return contrast(color, '#141a24') >= contrast(color, '#ffffff') ? '#141a24' : '#ffffff';
}

/* ------------------------------------------------------------ application */

export function applyAppearance(s: Settings) {
  const root = document.documentElement;
  const theme = THEMES.find((t) => t.id === s.theme) ?? THEMES[0];
  root.dataset.theme = theme.id;
  root.dataset.motion = s.reduceMotion ? 'reduced' : 'full';
  root.style.setProperty('--accent', s.accent);
  root.style.setProperty('--accent-text', ensureContrast(s.accent, theme.bg));
  root.style.setProperty('--on-accent', onColor(s.accent));
  root.style.setProperty('--fs', String(s.textScale));
  root.style.setProperty('--radius-k', String(CORNER_SCALE[s.corners] ?? 1));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg);
}
