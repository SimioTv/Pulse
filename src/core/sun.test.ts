import { describe, expect, it } from 'vitest';
import { isNight, sunTimes } from './sun';

const hm = (ms: number, tzOffsetH: number) => {
  const d = new Date(ms + tzOffsetH * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

describe('lever et coucher du soleil', () => {
  it('Paris, 21 juin : lever vers 5 h 47, coucher vers 21 h 58 (heure d’été)', () => {
    const t = sunTimes(new Date(Date.UTC(2026, 5, 21, 12)), 48.86, 2.35)!;
    expect(Math.abs(hm(t.rise, 2) - (5 * 60 + 47))).toBeLessThan(10);
    expect(Math.abs(hm(t.set, 2) - (21 * 60 + 58))).toBeLessThan(10);
  });
  it('Paris, 21 décembre : lever vers 8 h 41, coucher vers 16 h 56 (heure d’hiver)', () => {
    const t = sunTimes(new Date(Date.UTC(2026, 11, 21, 12)), 48.86, 2.35)!;
    expect(Math.abs(hm(t.rise, 1) - (8 * 60 + 41))).toBeLessThan(10);
    expect(Math.abs(hm(t.set, 1) - (16 * 60 + 56))).toBeLessThan(10);
  });
  it('nuit ou jour selon l’heure, avec le fuseau Europe/Paris', () => {
    expect(isNight(new Date(Date.UTC(2026, 11, 12, 22, 0)), 'Europe/Paris')).toBe(true);
    expect(isNight(new Date(Date.UTC(2026, 11, 12, 11, 0)), 'Europe/Paris')).toBe(false);
    expect(isNight(new Date(Date.UTC(2026, 5, 21, 19, 30)), 'Europe/Paris')).toBe(false);
    expect(isNight(new Date(Date.UTC(2026, 5, 21, 21, 0)), 'Europe/Paris')).toBe(true);
  });
  it('fuseau inconnu : estimation à partir du décalage, sans erreur', () => {
    expect(typeof isNight(new Date(Date.UTC(2026, 11, 12, 3, 0)), 'Asia/Tokyo')).toBe('boolean');
    expect(isNight(new Date(Date.UTC(2026, 11, 12, 15, 0)), 'Asia/Tokyo')).toBe(true);
  });
});
