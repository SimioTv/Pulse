import { beforeEach, describe, expect, it, vi } from 'vitest';

// Coffre natif simulé ; `failGet` imite le coffre Android momentanément indisponible.
const secure = new Map<string, string>();
let failGet = false;
const setSpy = vi.fn();
vi.mock('./secureStore', () => ({
  SecureStore: {
    get: async ({ key }: { key: string }) => {
      if (failGet) throw new Error('Coffre momentanément indisponible');
      return { value: secure.get(key) ?? null };
    },
    set: async ({ key, value }: { key: string; value: string }) => {
      setSpy(key);
      secure.set(key, value);
    },
    remove: async ({ key }: { key: string }) => void secure.delete(key),
  },
}));

const local = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
  get length() {
    return local.size;
  },
  key: (i: number) => [...local.keys()][i] ?? null,
  getItem: (k: string) => local.get(k) ?? null,
  setItem: (k: string, v: string) => void local.set(k, v),
  removeItem: (k: string) => void local.delete(k),
  clear: () => local.clear(),
} as Storage;

describe('coffre', () => {
  beforeEach(() => {
    secure.clear();
    local.clear();
    failGet = false;
    setSpy.mockClear();
    vi.resetModules();
  });

  it('chiffre, puis relit après un redémarrage', async () => {
    const v = await import('./vault');
    await v.openVault();
    v.vaultSet('session', { queue: [1, 2, 3] });
    await v.flush();
    const stored = [...local.values()].join('');
    expect(stored).not.toContain('queue');

    vi.resetModules();
    const again = await import('./vault');
    await again.openVault();
    expect(again.vaultGet('session')).toEqual({ queue: [1, 2, 3] });
  });

  it('coffre momentanément illisible : ni nouvelle clé, ni donnée effacée', async () => {
    const v = await import('./vault');
    await v.openVault();
    v.vaultSet('session', { queue: [1] });
    await v.flush();
    const before = new Map(local);
    const key = [...secure.values()][0];

    vi.resetModules();
    setSpy.mockClear();
    failGet = true;
    const broken = await import('./vault');
    await broken.openVault();
    expect(broken.vaultReady()).toBe(false);
    broken.vaultSet('session', { queue: [] });
    await broken.flush();
    expect(setSpy).not.toHaveBeenCalled();
    expect(local).toEqual(before);

    // Au lancement suivant, tout est là.
    vi.resetModules();
    failGet = false;
    const ok = await import('./vault');
    await ok.openVault();
    expect([...secure.values()][0]).toBe(key);
    expect(ok.vaultGet('session')).toEqual({ queue: [1] });
  });
});
