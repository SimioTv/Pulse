import { describe, expect, it } from 'vitest';
import { buildTaste, rankSuggestions, scoreTrack } from './taste';
import type { Track } from './jellyfin/types';

const tr = (id: string, albumId: string, genres: string[], extra: Partial<Track> = {}): Track => ({
  id,
  title: id,
  artist: 'A',
  album: albumId,
  albumId,
  durationMs: 1000,
  genres,
  ...extra,
});

describe('profil de goûts', () => {
  const liked = [tr('l1', 'al-jazz', ['Jazz'])];
  const disliked = [tr('d1', 'al-metal', ['Metal'])];
  const taste = buildTaste({ liked, disliked, played: [], excluded: new Set() });

  it('un titre « je n’aime pas » n’est jamais proposé', () => {
    expect(scoreTrack(taste, disliked[0])).toBe(-Infinity);
    const out = rankSuggestions(taste, [disliked[0], tr('x', 'al-x', ['Pop'])], { random: () => 0 });
    expect(out.map((t) => t.id).join()).toBe('x');
  });

  it('le genre et l’album aimés passent devant, le genre non aimé derrière', () => {
    const out = rankSuggestions(
      taste,
      [tr('m2', 'al-other', ['metal']), tr('p', 'al-p', ['Pop']), tr('j2', 'al-jazz', ['jazz'])],
      { random: () => 0 },
    );
    expect(out.map((t) => t.id).join()).toBe('j2,p,m2');
  });

  it('l’artiste n’est pas pénalisé : seul compte l’album ou le genre', () => {
    const sameArtistOtherAlbum = tr('s', 'al-new', ['Pop'], { artist: 'A' });
    expect(scoreTrack(taste, sameArtistOtherAlbum)).toBe(0);
  });

  it('un titre exclu de mes goûts ne compte pas', () => {
    const t2 = buildTaste({ liked, disliked: [], played: [], excluded: new Set(['l1']) });
    expect(t2.genres.size).toBe(0);
  });

  it('pas plus de deux titres d’un même album en tête', () => {
    const many = ['a', 'b', 'c'].map((id) => tr(id, 'al-jazz', ['Jazz']));
    const out = rankSuggestions(taste, [...many, tr('z', 'al-z', ['Pop'])], { random: () => 0 });
    expect(out.map((t) => t.id).join()).toBe('a,b,z,c');
  });
});
