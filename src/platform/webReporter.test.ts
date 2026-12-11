import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebReporter } from './webReporter';

interface Sent {
  path: string;
  ticks?: number;
}
let sent: Sent[] = [];
const realFetch = globalThis.fetch;
const realNow = Date.now;
let now = 1_000_000;

beforeEach(() => {
  sent = [];
  now = 1_000_000;
  Date.now = () => now;
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as { PositionTicks?: number };
    sent.push({ path: url.replace('https://jf.example', ''), ticks: body.PositionTicks });
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  Date.now = realNow;
});

function reporter() {
  const r = new WebReporter();
  r.configure({ serverUrl: 'https://jf.example', authHeader: 'MediaBrowser Token="x"' });
  return r;
}
/** Lecture normale de fromMs à toMs, par pas d'une seconde. */
function play(r: WebReporter, fromMs: number, toMs: number, durationMs: number) {
  for (let p = fromMs; p <= toMs; p += 1000) {
    now += 1000;
    r.tick(p, durationMs);
  }
}

describe('signalement à Jellyfin', () => {
  it('titre passé avant le seuil : jamais de « Playing », position absente puis nulle', () => {
    const r = reporter();
    r.track('a', false);
    play(r, 0, 60_000, 200_000);
    r.track('b', false);
    expect(sent.some((s) => s.path === '/Sessions/Playing')).toBe(false);
    expect(sent.filter((s) => s.path === '/Sessions/Playing/Progress').every((s) => s.ticks === undefined)).toBe(true);
    const stop = sent.find((s) => s.path === '/Sessions/Playing/Stopped');
    expect(stop?.ticks).toBe(0);
  });

  it('écoute comptée à la moitié, une seule fois, puis positions envoyées', () => {
    const r = reporter();
    r.track('a', false);
    play(r, 0, 150_000, 200_000);
    const starts = sent.filter((s) => s.path === '/Sessions/Playing');
    expect(starts.length).toBe(1);
    expect(starts[0].ticks).toBe(100_000 * 10_000);
    const after = sent.slice(sent.indexOf(starts[0]) + 1).filter((s) => s.path === '/Sessions/Playing/Progress');
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((s) => typeof s.ticks === 'number')).toBe(true);
    r.stop();
    expect(sent[sent.length - 1].ticks).toBe(150_000 * 10_000);
  });

  it('un saut dans le titre ne compte pas comme du temps écouté', () => {
    const r = reporter();
    r.track('a', false);
    play(r, 0, 10_000, 200_000);
    r.state(150_000, false);
    play(r, 151_000, 199_000, 200_000);
    expect(sent.some((s) => s.path === '/Sessions/Playing')).toBe(false);
  });

  it('titre long : compte à 4 min ; répétition : nouvelle écoute', () => {
    const r = reporter();
    r.track('a', false);
    play(r, 0, 241_000, 600_000);
    expect(sent.filter((s) => s.path === '/Sessions/Playing').length).toBe(1);
    r.replay();
    play(r, 0, 241_000, 600_000);
    expect(sent.filter((s) => s.path === '/Sessions/Playing').length).toBe(2);
  });
});
