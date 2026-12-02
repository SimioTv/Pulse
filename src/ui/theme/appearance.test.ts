import { describe, expect, it } from 'vitest';
import { contrast, ensureContrast, onColor, resolveAccent, resolveTheme, WALLPAPER_ACCENT } from './appearance';

describe('contrastes de la charte', () => {
  it('Rouge Corail est lisible sur Bleu Nuit (AA ≥ 4.5)', () => {
    expect(contrast('#FF4D5A', '#141A24')).toBeGreaterThanOrEqual(4.5);
  });
  it('le texte sur Rouge Corail est Bleu Nuit', () => {
    expect(onColor('#FF4D5A')).toBe('#141a24');
  });
  it('une couleur sombre est éclaircie jusqu’à être lisible', () => {
    const fixed = ensureContrast('#4F144C', '#141A24');
    expect(contrast(fixed, '#141A24')).toBeGreaterThanOrEqual(4.5);
  });
  it('une couleur déjà lisible est conservée', () => {
    expect(ensureContrast('#FF8552', '#141A24')).toBe('#ff8552');
  });
});

describe('thème clair', () => {
  it('Rouge Corail est assombri pour rester lisible sur fond clair', () => {
    const fixed = ensureContrast('#FF4D5A', '#F7F5F8');
    expect(contrast(fixed, '#F7F5F8')).toBeGreaterThanOrEqual(4.5);
    expect(fixed).not.toBe('#ff4d5a');
  });
  it('le texte Bleu Nuit est lisible sur le fond clair', () => {
    expect(contrast('#141A24', '#F7F5F8')).toBeGreaterThanOrEqual(7);
  });
});

describe('thème automatique et Material You', () => {
  it('« auto » suit le téléphone', () => {
    expect(resolveTheme('auto', true)).toBe('nuit');
    expect(resolveTheme('auto', false)).toBe('clair');
    expect(resolveTheme('oled', false)).toBe('oled');
    expect(resolveTheme('inconnu', false)).toBe('nuit');
  });
  it('l’accent du fond d’écran dépend du thème, avec repli sur Rouge Corail', () => {
    const sys = { dark: true, accentDark: '#AABBCC', accentLight: '#334455' };
    expect(resolveAccent(WALLPAPER_ACCENT, false, sys)).toBe('#AABBCC');
    expect(resolveAccent(WALLPAPER_ACCENT, true, sys)).toBe('#334455');
    expect(resolveAccent(WALLPAPER_ACCENT, true, { dark: false })).toBe('#FF4D5A');
    expect(resolveAccent('#00FF00', true, sys)).toBe('#00FF00');
    expect(resolveAccent('pas-une-couleur', true, sys)).toBe('#FF4D5A');
  });
});
