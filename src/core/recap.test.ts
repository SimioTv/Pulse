import { describe, expect, it } from 'vitest';
import { computeRecap, recapToOffer, yearRecapWeek, type Listen, type ListenTrack } from './recap';

const tracks: Record<string, ListenTrack> = {
  a: { title: 'A', artist: 'Kikesa', album: 'Rubi', albumId: 'r', genres: ['Rap'] },
  b: { title: 'B', artist: 'Kikesa, Ami', album: 'Rubi', albumId: 'r', genres: ['Rap', 'Pop'] },
  c: { title: 'C', artist: 'Autre', album: 'X', albumId: 'x', genres: ['Jazz'] },
};
const day = (d: number) => new Date(2026, 11, d, 12).getTime();
const listens: Listen[] = [
  [day(1), 'a', 180000],
  [day(1), 'a', 180000],
  [day(2), 'b', 120000],
  [day(3), 'c', 60000],
];

describe('récap', () => {
  it('compte minutes, écoutes et classements', () => {
    const r = computeRecap(listens, tracks);
    expect(r.minutes).toBe(9);
    expect(r.plays).toBe(4);
    expect(r.distinctTracks).toBe(3);
    expect(r.topTracks[0].item.id).toBe('a');
    expect(r.topTracks[0].plays).toBe(2);
    expect(r.topArtists[0].item.name).toBe('Kikesa');
    expect(r.topArtists[0].plays).toBe(3);
    expect(r.topAlbums[0].item.name).toBe('Rubi');
    expect(r.topGenres[0].item.name).toBe('Rap');
    expect(r.busiestDay).toBe(new Date(day(1)).getDay());
  });

  it('ignore les titres exclus de mes goûts', () => {
    const r = computeRecap(listens, tracks, new Set(['a']));
    expect(r.plays).toBe(2);
    expect(r.topTracks[0].item.id === 'a' ? 'a présent' : 'ok').toBe('ok');
  });

  it('période vide', () => {
    const r = computeRecap([], tracks);
    expect(r.plays).toBe(0);
    expect(r.busiestDay === null ? 'null' : 'x').toBe('null');
  });

  it('propose le mois précédent, ou l’année écoulée en janvier, une seule fois', () => {
    expect(recapToOffer(new Date(2026, 11, 4), undefined)).toBe('2026-11');
    expect(recapToOffer(new Date(2027, 0, 2), '2026-11')).toBe('2026');
    expect(recapToOffer(new Date(2027, 0, 20), '2026') ?? 'déjà vu').toBe('déjà vu');
    expect(recapToOffer(new Date(2027, 1, 1), '2026')).toBe('2027-01');
  });

  it('chaque année : seulement du 31 décembre au 7 janvier', () => {
    expect(recapToOffer(new Date(2026, 11, 4), undefined, 'year') ?? 'rien').toBe('rien');
    expect(recapToOffer(new Date(2026, 11, 31), undefined, 'year')).toBe('2026');
    expect(recapToOffer(new Date(2027, 0, 3), '2026', 'year') ?? 'déjà vu').toBe('déjà vu');
    expect(recapToOffer(new Date(2027, 0, 7), undefined, 'year')).toBe('2026');
    expect(recapToOffer(new Date(2027, 0, 8), undefined, 'year') ?? 'rien').toBe('rien');
    expect(recapToOffer(new Date(2027, 0, 2), undefined, 'never') ?? 'rien').toBe('rien');
    expect(yearRecapWeek(new Date(2027, 0, 1))).toBe('2026');
  });
});
