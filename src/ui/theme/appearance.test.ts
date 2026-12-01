import { describe, expect, it } from 'vitest';
import { contrast, ensureContrast, onColor } from './appearance';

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
