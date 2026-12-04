import { describe, expect, it } from 'vitest';
import { sanitizeSettings } from './settings';

describe('sanitizeSettings', () => {
  it('garde les valeurs valides et remet les autres par défaut', () => {
    const s = sanitizeSettings({
      normalize: false,
      theme: 'oled',
      textScale: 1.1,
      quality: 'flac',
      downloadQuotaGb: 'beaucoup',
      corners: 42,
      reduceMotion: 'oui',
      inconnu: true,
    });
    expect(s.normalize).toBe(false);
    expect(s.theme).toBe('oled');
    expect(s.textScale).toBe(1.1);
    expect(s.quality).toBe('original');
    expect(s.downloadQuotaGb).toBe(0);
    expect(s.corners).toBe('soft');
    expect(s.reduceMotion).toBe(false);
    expect('inconnu' in s).toBe(false);
  });

  it('résiste aux contenus qui ne sont pas des objets', () => {
    expect(sanitizeSettings(null).theme).toBe('nuit');
    expect(sanitizeSettings([1, 2]).theme).toBe('nuit');
    expect(sanitizeSettings('texte').theme).toBe('nuit');
  });
});
