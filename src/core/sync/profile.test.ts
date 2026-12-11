import { describe, expect, it } from 'vitest';
import type { Payload } from './merge';
import { collect, forgetDevice, joinProfile, profileDocOf, publish, readProfile, PROFILE_DOC } from './profile';
import type { PrefsStore } from './protocol';

class Memory implements PrefsStore {
  docs = new Map<string, Record<string, string>>();
  async read(doc: string) {
    return { ...(this.docs.get(doc) ?? {}) };
  }
  async write(doc: string, prefs: Record<string, string>) {
    this.docs.set(doc, { ...prefs });
  }
}

const dev = (id: string, name: string, at = Date.now()) => ({ id, name, os: 'Test', app: '0.9.3', at });
const payload = (pin: string, at: number): Payload => ({
  v: 1,
  at,
  ledger: { [`p:${pin}`]: { v: true, t: at } },
  journal: { '2026-12': { listens: [[at, 'tr1', 120000]], tracks: { tr1: { title: 'Titre' } } } },
});

describe('profil partagé (sans autorisation entre appareils)', () => {
  it('le premier appareil crée le profil, le second le rejoint avec la même clé de télécommande', async () => {
    const s = new Memory();
    const a = await joinProfile(s, await profileDocOf('A'), dev('A', 'Téléphone'));
    const b = await joinProfile(s, await profileDocOf('B'), dev('B', 'PC'));
    expect(a.id).toBe(b.id);
    expect(a.remote).toBe(b.remote);
    expect(Object.keys(b.devices).length).toBe(2);
  });

  it("chaque appareil lit les données de l'autre, une seule fois par publication", async () => {
    const s = new Memory();
    const da = await profileDocOf('A');
    const db = await profileDocOf('B');
    await joinProfile(s, da, dev('A', 'Téléphone'));
    const p = await joinProfile(s, db, dev('B', 'PC'));
    await publish(s, da, payload('album:42', 1000));
    const seen: Record<string, number> = {};
    const got = await collect(s, p, db, seen);
    expect(got.length).toBe(1);
    expect(got[0].deviceId).toBe('A');
    expect(got[0].payload.ledger['p:album:42']?.v).toBe(true);
    expect(got[0].payload.journal['2026-12'].listens.length).toBe(1);
    seen[got[0].doc] = got[0].at;
    expect((await collect(s, p, db, seen)).length).toBe(0);
    await publish(s, da, payload('artist:7', 2000));
    expect((await collect(s, p, db, seen)).length).toBe(1);
  });

  it('ignore ses propres données et les documents illisibles', async () => {
    const s = new Memory();
    const da = await profileDocOf('A');
    const db = await profileDocOf('B');
    await joinProfile(s, da, dev('A', 'Téléphone'));
    const p = await joinProfile(s, db, dev('B', 'PC'));
    await publish(s, db, payload('x', 1));
    await s.write(da, { n: '1', at: '5', c0: 'pas-du-gzip' });
    expect((await collect(s, p, db, {})).length).toBe(0);
  });

  it('retirer un appareil le sort de la liste et efface ses données', async () => {
    const s = new Memory();
    const da = await profileDocOf('A');
    await joinProfile(s, da, dev('A', 'Téléphone'));
    await publish(s, da, payload('x', 1));
    await forgetDevice(s, da);
    expect(Object.keys((await readProfile(s))!.devices).length).toBe(0);
    expect(Object.keys(await s.read(da)).length).toBe(0);
  });

  it('filtre une liste d’appareils malformée', async () => {
    const s = new Memory();
    await joinProfile(s, await profileDocOf('A'), dev('A', 'Téléphone'));
    const raw = await s.read(PROFILE_DOC);
    const devices = JSON.parse(raw.devices);
    devices['../../etc'] = { id: 'x', name: 'pirate' };
    devices[Object.keys(devices)[0]].name = 'N'.repeat(500);
    await s.write(PROFILE_DOC, { ...raw, devices: JSON.stringify(devices) });
    const p = (await readProfile(s))!;
    expect(Object.keys(p.devices).length).toBe(1);
    expect(Object.values(p.devices)[0].name.length).toBe(64);
  });
});
