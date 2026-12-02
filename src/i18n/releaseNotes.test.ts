import { describe, expect, it } from 'vitest';
import { compareVersions, notesToShow, RELEASE_NOTES } from './releaseNotes';

describe('notes de version', () => {
  it('compare les versions numériquement', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThanOrEqual(1);
    expect(compareVersions('0.6.0', '0.6.0')).toBe(0);
  });

  it('rien à la première installation', () => {
    expect(notesToShow('0.6.0', null, false).length).toBe(0);
  });

  it('la version actuelle pour un utilisateur venant d’avant ce système', () => {
    expect(
      notesToShow('0.6.0', null, true)
        .map((n) => n.version)
        .join(),
    ).toBe('0.6.0');
  });

  it('les versions manquées depuis la dernière vue', () => {
    expect(
      notesToShow('0.6.0', '0.5.0', true)
        .map((n) => n.version)
        .join(),
    ).toBe('0.6.0,0.5.1');
    expect(notesToShow('0.6.0', '0.6.0', true).length).toBe(0);
  });

  it('chaque note existe dans les deux langues, avec le même nombre de points', () => {
    for (const n of RELEASE_NOTES) expect(n.fr.length === n.en.length && n.fr.length > 0).toBe(true);
  });
});

describe('version publiée', () => {
  it('la version de package.json a ses notes', () => {
    expect(RELEASE_NOTES[0].version).toBe(__APP_VERSION__);
  });
});
