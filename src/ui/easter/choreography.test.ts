import { describe, expect, it } from 'vitest';
import { choreograph, TARGET_MAX_MS, TARGET_MIN_MS } from './choreography';
import { DUCK_PATHS } from './duckPaths';

describe('balades du canard', () => {
  it('propose 10 balades différentes', () => {
    expect(DUCK_PATHS.length).toBe(10);
    expect(new Set(DUCK_PATHS.map((p) => p.name)).size).toBe(10);
  });
  for (const path of DUCK_PATHS) {
    for (const [vw, vh] of [
      [412, 915],
      [800, 1280],
    ]) {
      it(`${path.name} (${vw}×${vh}) dure 5 à 7 s, tombe du haut et sort par un côté`, () => {
        const c = choreograph(path, vw, vh);
        expect(c.total).toBeGreaterThanOrEqual(TARGET_MIN_MS - 50);
        expect(c.total).toBeLessThan(TARGET_MAX_MS + 50);
        expect(c.poses[0].y).toBeLessThan(0);
        const end = c.poses[c.poses.length - 1];
        expect(path.exit === 'left' ? end.x < -30 : end.x > vw + 30).toBe(true);
        for (let i = 1; i < c.poses.length; i++) expect(c.poses[i].t).toBeGreaterThanOrEqual(c.poses[i - 1].t);
      });
    }
  }
});
