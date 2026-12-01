import { describe, expect, it } from 'vitest';
import { formatLongDuration, formatTime, plural } from './format';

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

describe('formatLongDuration / plural', () => {
  it('affiche minutes puis heures', () => {
    expect(formatLongDuration(33 * 60_000)).toBe('33 min');
    expect(formatLongDuration(90 * 60_000)).toBe('1 h 30 min');
    expect(formatLongDuration(120 * 60_000)).toBe('2 h');
  });
  it('accorde au pluriel', () => {
    expect(plural(1, 'titre', 'titres')).toBe('1 titre');
    expect(plural(3, 'titre', 'titres')).toBe('3 titres');
  });
});
