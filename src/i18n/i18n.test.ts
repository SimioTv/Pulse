import { afterEach, describe, expect, it } from 'vitest';
import { resolveLang, setLang, t } from './index';
import { MESSAGES } from './messages';

afterEach(() => setLang('fr'));

describe('langues', () => {
  it('suit la langue du téléphone en mode auto', () => {
    expect(resolveLang('auto', 'fr-CA')).toBe('fr');
    expect(resolveLang('auto', 'de-DE')).toBe('en');
    expect(resolveLang('en', 'fr-FR')).toBe('en');
  });

  it('remplace les variables', () => {
    setLang('en');
    expect(t('error.server', { status: 502 })).toBe('Server error (502)');
  });

  it('ne formate pas une année comme un nombre', () => {
    setLang('fr');
    expect(t('time.hours', { h: 2026 })).toBe('2026 h');
  });

  it('aucun texte vide, dans les deux langues', () => {
    for (const [key, [fr, en]] of Object.entries(MESSAGES)) {
      for (const v of [fr, en]) {
        const parts = typeof v === 'string' ? [v] : [v.one, v.other];
        for (const p of parts) expect(p.trim().length > 0 ? key : `${key} vide`).toBe(key);
      }
    }
  });
});
