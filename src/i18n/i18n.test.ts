import { afterEach, describe, expect, it } from 'vitest';
import { resolveLang, setLang, t } from './index';
import { MESSAGES, type Plural } from './messages';
import { DE } from './locales/de';
import { ES } from './locales/es';
import { IT } from './locales/it';
import { PT } from './locales/pt';

afterEach(() => setLang('fr'));

describe('langues', () => {
  it('suit la langue du téléphone en mode auto', () => {
    expect(resolveLang('auto', 'fr-CA')).toBe('fr');
    expect(resolveLang('auto', 'de-DE')).toBe('de');
    expect(resolveLang('auto', 'pt-BR')).toBe('pt');
    expect(resolveLang('auto', 'es-419')).toBe('es');
    expect(resolveLang('auto', 'it')).toBe('it');
    expect(resolveLang('auto', 'ja-JP')).toBe('en');
    expect(resolveLang('auto', 'english')).toBe('en');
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

  it('chaque langue a tous les textes, avec les mêmes variables que l’anglais', () => {
    const vars = (v: string) =>
      [...v.matchAll(/\{(\w+)\}/g)]
        .map((m) => m[1])
        .sort()
        .join(',');
    const parts = (v: string | Plural) => (typeof v === 'string' ? [v] : [v.one, v.other]);
    for (const [code, tr] of Object.entries({ es: ES, de: DE, pt: PT, it: IT })) {
      for (const [key, [, en]] of Object.entries(MESSAGES)) {
        const v = (tr as Record<string, string | Plural>)[key];
        expect(v === undefined ? `${code}:${key} manquant` : code).toBe(code);
        const a = parts(en);
        const b = parts(v);
        expect(b.length === a.length ? code : `${code}:${key} pluriel`).toBe(code);
        a.forEach((p, i) => expect(`${code}:${key}:${vars(b[i])}`).toBe(`${code}:${key}:${vars(p)}`));
        b.forEach((p) => expect(p.trim().length > 0 ? code : `${code}:${key} vide`).toBe(code));
      }
    }
  });

  it('affiche les autres langues', () => {
    setLang('de');
    expect(t('common.tracks', { n: 2 })).toBe('2 Titel');
    setLang('es');
    expect(t('error.server', { status: 500 })).toBe('Error del servidor (500)');
    setLang('it');
    expect(t('common.tracks', { n: 1 })).toBe('1 brano');
  });
});
