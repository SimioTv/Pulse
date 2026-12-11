import { describe, expect, it } from 'vitest';
import { listenThresholdMs } from './listen';

describe('seuil d’écoute', () => {
  it('la moitié du titre, au moins 30 s, au plus 4 min', () => {
    expect(listenThresholdMs(200_000)).toBe(100_000);
    expect(listenThresholdMs(40_000)).toBe(30_000);
    expect(listenThresholdMs(600_000)).toBe(240_000);
    expect(listenThresholdMs(480_000)).toBe(240_000);
  });
  it('titre très court : presque en entier ; durée inconnue : 4 min', () => {
    expect(listenThresholdMs(20_000)).toBe(18_000);
    expect(listenThresholdMs(0)).toBe(240_000);
    expect(listenThresholdMs(Number.NaN)).toBe(240_000);
  });
});
