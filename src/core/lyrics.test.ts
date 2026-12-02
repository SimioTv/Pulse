import { describe, expect, it } from 'vitest';
import { activeLineIndex, parseLyrics } from './lyrics';

const TICKS = 10_000; // 1 ms

describe('paroles', () => {
  it('lit des paroles synchronisées (ticks → ms)', () => {
    const l = parseLyrics({
      Metadata: { IsSynced: true },
      Lyrics: [
        { Text: 'Un', Start: 1000 * TICKS },
        { Text: 'Deux', Start: 3500 * TICKS },
      ],
    });
    expect(l?.synced).toBe(true);
    expect(l?.lines[1].startMs).toBe(3500);
  });

  it('traite comme non synchronisées des lignes toutes à 0', () => {
    const l = parseLyrics({
      Lyrics: [
        { Text: 'A', Start: 0 },
        { Text: 'B', Start: 0 },
      ],
    });
    expect(l?.synced).toBe(false);
  });

  it('respecte IsSynced: false', () => {
    const l = parseLyrics({
      Metadata: { IsSynced: false },
      Lyrics: [
        { Text: 'A', Start: 1 },
        { Text: 'B', Start: 9e7 },
      ],
    });
    expect(l?.synced).toBe(false);
  });

  it('renvoie null sans texte', () => {
    expect(parseLyrics({ Lyrics: [{ Text: '  ' }] })).toBe(null);
    expect(parseLyrics(null)).toBe(null);
  });

  it('trouve la ligne en cours', () => {
    const lines = [
      { text: 'a', startMs: 1000 },
      { text: 'b', startMs: 2000 },
      { text: 'c', startMs: 5000 },
    ];
    expect(activeLineIndex(lines, 500)).toBe(-1);
    expect(activeLineIndex(lines, 1000)).toBe(0);
    expect(activeLineIndex(lines, 4999)).toBe(1);
    expect(activeLineIndex(lines, 9e9)).toBe(2);
  });
});
