import { beforeEach, describe, expect, it, vi } from 'vitest';

// Coffre simulé : « chiffrer » = copier, noms opaques = noms en clair.
vi.mock('../platform/vault', () => ({
  openBytes: async (b: Uint8Array) => b,
  sealBytes: async (b: Uint8Array) => b,
  opaqueId: async (v: string) => v,
  vaultReady: () => true,
  vaultGet: () => undefined,
  vaultSet: () => undefined,
}));
vi.mock('./syncLedger', () => ({ journalClearedAt: () => 0, recordChange: () => undefined }));

/** IndexedDB minimale en mémoire ; `failReads` fait échouer les lectures (base momentanément indisponible). */
const rows = new Map<string, unknown>();
let failReads = false;
function fakeIndexedDb() {
  const store = {
    get: (key: string) => ({ result: rows.get(key) }),
    put: (v: { key: string }) => {
      rows.set(v.key, structuredClone(v));
      return { result: undefined };
    },
    clear: () => {
      rows.clear();
      return { result: undefined };
    },
  };
  const db = {
    objectStoreNames: { contains: () => true },
    transaction: () => {
      const t: Record<string, (() => void) | null | unknown> = { oncomplete: null, onerror: null, onabort: null };
      t.objectStore = () => ({
        get: (k: string) => {
          const r = store.get(k);
          setTimeout(() => (failReads ? (t.onabort as () => void)() : (t.oncomplete as () => void)()));
          return r;
        },
        put: (v: { key: string }) => {
          const r = store.put(v);
          setTimeout(() => (t.oncomplete as () => void)());
          return r;
        },
      });
      return t;
    },
  };
  return {
    open: () => {
      const req: Record<string, unknown> = { result: db };
      setTimeout(() => (req.onsuccess as () => void)());
      return req;
    },
  };
}

const track = (id: string) => ({ id, title: id, artist: 'A', album: 'B', durationMs: 200_000 }) as never;
const MARCH = new Date(2026, 2, 10).getTime();

describe('journal', () => {
  beforeEach(() => {
    rows.clear();
    failReads = false;
    vi.resetModules();
    (globalThis as { indexedDB?: unknown }).indexedDB = fakeIndexedDb();
  });

  it('une lecture ratée n’écrase jamais le mois déjà enregistré', async () => {
    const j = await import('./journal');
    j.setJournalAccount('acc');
    await j.logListen(track('t1'), MARCH, 60_000);
    await j.logListen(track('t2'), MARCH + 1000, 60_000);
    await j.flushJournal();
    expect(rows.has('journal|acc|2026-03')).toBe(true);

    // Nouveau lancement : la base refuse la lecture une fois.
    vi.resetModules();
    const again = await import('./journal');
    again.setJournalAccount('acc');
    failReads = true;
    expect(await again.logListen(track('t3'), MARCH + 2000, 60_000)).toBeNull();
    await again.flushJournal();

    // La lecture revient : les deux écoutes sont intactes, la nouvelle s'ajoute.
    failReads = false;
    await again.logListen(track('t4'), MARCH + 3000, 60_000);
    await again.flushJournal();
    const { listens } = await again.listensFor('2026-03');
    expect(listens.map((l) => l[1])).toEqual(['t1', 't2', 't4']);
  });
});
