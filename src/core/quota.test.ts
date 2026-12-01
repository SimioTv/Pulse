import { describe, expect, it } from 'vitest';
import { estimateTrackBytes, fitInQuota } from './quota';

describe('quota de téléchargement', () => {
  it('estime un MP3 320 kb/s de 4 min à ~9,6 Mo', () => {
    const b = estimateTrackBytes({ durationMs: 240_000, codec: 'mp3' }, '320');
    expect(b).toBeGreaterThanOrEqual(9_600_000);
    expect(b).toBeLessThan(10_000_000);
  });
  it('utilise le débit réel du fichier en qualité originale', () => {
    expect(estimateTrackBytes({ durationMs: 8_000, bitrate: 1_000_000 }, 'original')).toBe(1_030_000);
  });
  it('s’arrête quand la place manque, sans dépasser', () => {
    const r = fitInQuota([4, 3, 1, 4], (n) => n, 2, 10);
    expect(r.accepted.join()).toBe('4,3,1');
    expect(r.rejected.join()).toBe('4');
  });
  it('0 = illimité', () => {
    expect(fitInQuota([5, 5], (n) => n, 99, 0).accepted.length).toBe(2);
  });
});
