import { describe, expect, it } from 'vitest';
import { buildAuthHeader, normalizeServerUrl, tidyServerInput } from './client';

describe('normalizeServerUrl (sécurité)', () => {
  it('ajoute https:// et retire la barre finale', () => {
    expect(normalizeServerUrl('jellyfin.exemple.fr/')).toBe('https://jellyfin.exemple.fr');
  });
  it('refuse HTTP non chiffré', () => {
    expect(() => normalizeServerUrl('http://jellyfin.exemple.fr')).toThrow();
  });
  it('refuse les identifiants dans l’adresse', () => {
    expect(() => normalizeServerUrl('https://user:pass@jellyfin.exemple.fr')).toThrow();
  });
  it('refuse les autres protocoles', () => {
    expect(() => normalizeServerUrl('javascript:alert(1)')).toThrow();
    expect(() => normalizeServerUrl('file:///etc/passwd')).toThrow();
  });
});

describe('tidyServerInput (saisie)', () => {
  it('remet le préfixe si le champ est vidé', () => {
    expect(tidyServerInput('')).toBe('https://');
  });
  it('fusionne une adresse collée après le préfixe', () => {
    expect(tidyServerInput('https://https://music.exemple.fr')).toBe('https://music.exemple.fr');
    expect(tidyServerInput('https://http://music.exemple.fr')).toBe('http://music.exemple.fr');
  });
  it('laisse une saisie normale intacte', () => {
    expect(tidyServerInput('https://music.exemple.fr')).toBe('https://music.exemple.fr');
  });
  it('considère le préfixe seul comme une adresse manquante', () => {
    expect(() => normalizeServerUrl('https://')).toThrow('manquante');
  });
});

describe('buildAuthHeader (sécurité)', () => {
  it('empêche l’injection d’en-têtes', () => {
    const h = buildAuthHeader('abc"\r\nX-Evil: 1', 'tok\nen');
    expect(h).not.toMatch(/[\r\n]/);
    expect(h).toContain('DeviceId="abcX-Evil: 1"');
    expect(h).toContain('Token="token"');
  });
});
