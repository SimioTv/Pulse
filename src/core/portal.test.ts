import { describe, expect, it } from 'vitest';
import { portalImage } from './portal';
import type { JellyfinClient } from './jellyfin/client';

const client = { session: { serverUrl: 'https://jf.example.com' } } as unknown as JellyfinClient;

describe('Portal', () => {
  it('ne sert que des visuels Portal du serveur connecté', () => {
    expect(portalImage(client, 'Portal/Image/0123456789abcdef0123456789abcdef')).toBe(
      'https://jf.example.com/Portal/Image/0123456789abcdef0123456789abcdef',
    );
    expect(portalImage(client, 'https://evil.example/x.jpg')).toBeUndefined();
    expect(portalImage(client, 'Portal/Image/../../Users')).toBeUndefined();
    expect(portalImage(client, null)).toBeUndefined();
  });
});
