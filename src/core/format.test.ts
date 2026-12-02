import { describe, expect, it } from 'vitest';
import { formatLongDuration, formatTime } from './format';
import { setLang } from '../i18n';

describe('formatTime', () => {
  it('formate minutes et secondes', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65_000)).toBe('1:05');
  });
  it('ajoute les heures au-delà de 60 min', () => {
    expect(formatTime(3_725_000)).toBe('1:02:05');
  });
  it('résiste aux valeurs invalides', () => {
    expect(formatTime(-5)).toBe('0:00');
    expect(formatTime(Number.NaN)).toBe('0:00');
  });
});

describe('formatLongDuration', () => {
  it('affiche minutes puis heures', () => {
    setLang('fr');
    expect(formatLongDuration(33 * 60_000)).toBe('33 min');
    expect(formatLongDuration(90 * 60_000)).toBe('1 h 30 min');
    expect(formatLongDuration(120 * 60_000)).toBe('2 h');
  });
});

describe('formatLongDuration (anglais)', () => {
  it('traduit les unités', () => {
    setLang('en');
    expect(formatLongDuration(90 * 60_000)).toBe('1 hr 30 min');
    setLang('fr');
  });
});
