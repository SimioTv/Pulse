import { describe, expect, it } from 'vitest';
import { cleanGenres } from './client';

describe('genres', () => {
  it('retire les étiquettes parasites et regroupe les variantes', () => {
    const out = cleanGenres([
      { id: 'a', name: '0' },
      { id: 'b', name: 'alternative rock' },
      { id: 'c', name: 'Alternative Rock' },
      { id: 'd', name: 'Hip-Hop' },
      { id: 'e', name: 'hip hop' },
      { id: 'f', name: ' - ' },
      { id: 'g', name: 'Électro' },
      { id: 'h', name: 'electro' },
      { id: 'i', name: 'Alternative Rock/Indie Rock' },
    ]);
    expect(out).toEqual([
      { id: 'b,c', name: 'Alternative Rock' },
      { id: 'd,e', name: 'Hip-Hop' },
      { id: 'g,h', name: 'Électro' },
      { id: 'i', name: 'Alternative Rock/Indie Rock' },
    ]);
  });
});
