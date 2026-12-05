import { describe, expect, it } from 'vitest';
import { newProfileKey, remoteKey } from '../sync/crypto';
import { decodeCommand, encodeCommand, ReplayGuard, validCommand, WIRE_PREFIX } from './protocol';

const PHONE = 'phone-1';
const PC = 'pc-1';

async function keys() {
  const k = newProfileKey();
  return { key: await remoteKey(k, 'prof'), other: await remoteKey(newProfileKey(), 'prof') };
}

describe('télécommande', () => {
  it('commande valide : ouverte une seule fois (pas de rejeu)', async () => {
    const { key } = await keys();
    const wire = await encodeCommand(key, 'prof', { from: PHONE, name: 'Pixel 8', to: PC, c: { t: 'toggle' } });
    expect(wire.startsWith(WIRE_PREFIX)).toBe(true);
    const guard = new ReplayGuard();
    const env = await decodeCommand(key, 'prof', PC, wire, guard);
    expect(env?.c).toEqual({ t: 'toggle' });
    expect(env?.name).toBe('Pixel 8');
    expect(await decodeCommand(key, 'prof', PC, wire, guard)).toBeNull();
  });

  it('refusée : autre clé, autre profil, autre PC, trop ancienne, altérée', async () => {
    const { key, other } = await keys();
    const wire = await encodeCommand(key, 'prof', { from: PHONE, name: 'x', to: PC, c: { t: 'next' } });
    expect(await decodeCommand(other, 'prof', PC, wire, new ReplayGuard())).toBeNull();
    expect(await decodeCommand(key, 'autre', PC, wire, new ReplayGuard())).toBeNull();
    expect(await decodeCommand(key, 'prof', 'pc-2', wire, new ReplayGuard())).toBeNull();
    const old = await encodeCommand(
      key,
      'prof',
      { from: PHONE, name: 'x', to: PC, c: { t: 'next' } },
      Date.now() - 120_000,
    );
    expect(await decodeCommand(key, 'prof', PC, old, new ReplayGuard())).toBeNull();
    const tampered = wire.slice(0, -4) + (wire.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(await decodeCommand(key, 'prof', PC, tampered, new ReplayGuard())).toBeNull();
    expect(await decodeCommand(key, 'prof', PC, 'play', new ReplayGuard())).toBeNull();
  });

  it('commandes : formes strictes', () => {
    expect(validCommand({ t: 'load', ids: ['a1', 'b2'], index: 1, pos: 0 })).toBe(true);
    expect(validCommand({ t: 'load', ids: ['a1'], index: 1, pos: 0 })).toBe(false);
    expect(validCommand({ t: 'load', ids: ['../x'], index: 0, pos: 0 })).toBe(false);
    expect(validCommand({ t: 'load', ids: Array(201).fill('a'), index: 0, pos: 0 })).toBe(false);
    expect(validCommand({ t: 'vol', v: 101 })).toBe(false);
    expect(validCommand({ t: 'seek', pos: -1 })).toBe(false);
    expect(validCommand({ t: 'shell' })).toBe(false);
  });

  it('nom de l’appareil nettoyé', async () => {
    const { key } = await keys();
    const wire = await encodeCommand(key, 'prof', {
      from: PHONE,
      name: 'A\u0007B'.padEnd(200, 'z'),
      to: PC,
      c: { t: 'stop' },
    });
    const env = await decodeCommand(key, 'prof', PC, wire, new ReplayGuard());
    expect(env?.name.startsWith('AB')).toBe(true);
    expect(env?.name.length).toBe(64);
  });
});
