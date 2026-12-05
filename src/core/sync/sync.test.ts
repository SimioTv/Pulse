import { describe, expect, it } from 'vitest';
import {
  commitment,
  decryptPayload,
  encryptPayload,
  generateDeviceKeys,
  newProfileKey,
  newRecoveryCode,
  openWithRecovery,
  pairingCode,
  sealWithRecovery,
  unwrapProfileKey,
  wrapProfileKey,
} from './crypto';
import { newerEntries, sanitizeLedger, sanitizePayload, type Payload } from './merge';
import {
  announce,
  approve,
  checkPending,
  createProfile,
  deny,
  docOf,
  joinWithRecovery,
  pull,
  push,
  readIndex,
  scanRequests,
  setRecovery,
  type Me,
  type Pin,
  type PrefsStore,
} from './protocol';

/** Stockage en mémoire, comme les préférences Jellyfin (remplacement complet à l'écriture). */
function memoryStore(): PrefsStore & { docs: Map<string, Record<string, string>> } {
  const docs = new Map<string, Record<string, string>>();
  return {
    docs,
    async read(doc) {
      return { ...(docs.get(doc) ?? {}) };
    },
    async write(doc, prefs) {
      docs.set(doc, { ...prefs });
    },
  };
}

async function device(id: string, name: string): Promise<Me> {
  return { deviceId: id, keys: await generateDeviceKeys(), info: { name, os: 'Test', app: '0.9.0' } };
}

const payload = (n: number): Payload => ({
  v: 1,
  at: n,
  ledger: { 's:autoplay': { v: false, t: n } },
  journal: { '2026-12': { listens: [[n, 'track1', 45000]], tracks: { track1: { title: 'Intro' } } } },
});

describe('chiffrement', () => {
  it('clé du profil emballée pour un appareil, lisible par lui seul', async () => {
    const a = await generateDeviceKeys();
    const b = await generateDeviceKeys();
    const c = await generateDeviceKeys();
    const k = newProfileKey();
    const w = await wrapProfileKey(k, a.privateJwk, b.publicJwk, 'P', 'dev-b');
    const back = await unwrapProfileKey(w, b.privateJwk, a.publicJwk, 'P', 'dev-b');
    expect(Array.from(back)).toEqual(Array.from(k));
    // Un autre appareil, ou une autre clé d'approbateur, ne peut pas l'ouvrir.
    await expect(unwrapProfileKey(w, c.privateJwk, a.publicJwk, 'P', 'dev-b')).rejects.toThrow();
    await expect(unwrapProfileKey(w, b.privateJwk, c.publicJwk, 'P', 'dev-b')).rejects.toThrow();
    // Liée au profil et à l'appareil destinataire.
    await expect(unwrapProfileKey(w, b.privateJwk, a.publicJwk, 'Q', 'dev-b')).rejects.toThrow();
    await expect(unwrapProfileKey(w, b.privateJwk, a.publicJwk, 'P', 'dev-c')).rejects.toThrow();
  });

  it('données compressées et chiffrées, liées au profil et à l appareil', async () => {
    const k = newProfileKey();
    const s = await encryptPayload(k, payload(1), 'P', 'd1');
    expect(JSON.stringify(s).includes('Intro')).toBe(false);
    const back = await decryptPayload<Payload>(k, s, 'P', 'd1');
    expect(back.journal['2026-12'].tracks.track1.title).toBe('Intro');
    await expect(decryptPayload(k, s, 'P', 'd2')).rejects.toThrow();
    await expect(decryptPayload(newProfileKey(), s, 'P', 'd1')).rejects.toThrow();
  });

  it('code de vérification identique des deux côtés, différent si une clé change', async () => {
    const n = await generateDeviceKeys();
    const a = await generateDeviceKeys();
    const x = await generateDeviceKeys();
    const c1 = await pairingCode(n.publicJwk, a.publicJwk, 'na', 'nn');
    expect(c1).toMatch(/^\d{3} \d{3}$/);
    expect(await pairingCode(n.publicJwk, a.publicJwk, 'na', 'nn')).toBe(c1);
    expect(await pairingCode(x.publicJwk, a.publicJwk, 'na', 'nn')).not.toBe(c1);
    expect(await commitment(n.publicJwk, 'nn')).not.toBe(await commitment(x.publicJwk, 'nn'));
  });

  it('code de secours : bon code accepté (tirets et minuscules tolérés), mauvais refusé', async () => {
    const k = newProfileKey();
    const code = newRecoveryCode();
    expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);
    const box = await sealWithRecovery(k, code, 'P');
    const back = await openWithRecovery(box, code.toLowerCase().replace(/-/g, ' '), 'P');
    expect(Array.from(back)).toEqual(Array.from(k));
    await expect(openWithRecovery(box, newRecoveryCode(), 'P')).rejects.toThrow();
    // Nombre de tours abaissé par le serveur : refusé.
    await expect(openWithRecovery({ ...box, iter: 1 }, code, 'P')).rejects.toThrow();
  });
});

describe('fusion', () => {
  it('la modification la plus récente l emporte', () => {
    const local = { 's:autoplay': { v: true, t: 100 }, 'x:t1': { v: true, t: 50 } };
    const remote = { 's:autoplay': { v: false, t: 200 }, 'x:t1': { v: null, t: 40 }, 'p:al1': { v: true, t: 10 } };
    expect(newerEntries(local, remote, 1000)).toEqual({
      's:autoplay': { v: false, t: 200 },
      'p:al1': { v: true, t: 10 },
    });
  });

  it('dates dans le futur ramenées à maintenant ; entrées invalides ignorées', () => {
    expect(newerEntries({}, { 's:a': { v: 1, t: 9e15 } }, 1000)).toEqual({ 's:a': { v: 1, t: 1000 } });
    expect(sanitizeLedger({ 'zz:a': { v: 1, t: 1 }, 's:b': { v: { o: 1 }, t: 1 }, 's:c': { v: 2, t: 3 } })).toEqual({
      's:c': { v: 2, t: 3 },
    });
    expect(sanitizePayload({ v: 2 })).toBe(null);
  });
});

describe('échange entre appareils', () => {
  it('premier appareil, puis approbation d un second avec le même code', async () => {
    const store = memoryStore();
    const phone = await device('phone', 'Galaxy');
    const pc = await device('pc', 'PC-ARTHUR');
    const { profileId, key } = await createProfile(store, phone);
    await push(store, phone, key, profileId, payload(1));

    const nonce = await announce(store, pc);
    expect((await checkPending(store, pc, nonce)).state).toBe('waiting');

    const nonces: Record<string, string> = {};
    let reqs = await scanRequests(store, phone, nonces);
    expect(reqs).toHaveLength(1);
    expect(reqs[0].code).toBeUndefined(); // le PC n'a pas encore révélé son aléa

    const st = await checkPending(store, pc, nonce);
    expect(st.state).toBe('code');
    const pin = (st as { pin: Pin }).pin;
    const pcCode = (st as { code: string }).code;

    reqs = await scanRequests(store, phone, nonces);
    expect(reqs[0].code).toBe(pcCode);
    expect(reqs[0].card.name).toBe('PC-ARTHUR');

    await approve(store, phone, key, profileId, reqs[0]);
    const done = await checkPending(store, pc, nonce, pin);
    expect(done.state).toBe('approved');
    const got = done as { key: Uint8Array; profileId: string };
    expect(got.profileId).toBe(profileId);
    expect(Array.from(got.key)).toEqual(Array.from(key));

    const fromPhone = await pull(store, pc, got.key as Uint8Array<ArrayBuffer>, profileId);
    expect(fromPhone).toHaveLength(1);
    expect(fromPhone[0].deviceId).toBe('phone');
    expect(fromPhone[0].payload.ledger['s:autoplay'].v).toBe(false);
    // Rien de lisible côté serveur.
    expect(JSON.stringify([...store.docs.values()]).includes('track1')).toBe(false);
  });

  it('réponse de l approbateur modifiée après coup : ignorée (pas de code « cherché » par le serveur)', async () => {
    const store = memoryStore();
    const phone = await device('phone', 'Galaxy');
    const pc = await device('pc', 'PC');
    const { profileId, key } = await createProfile(store, phone);
    const nonce = await announce(store, pc);
    const nonces: Record<string, string> = {};
    await scanRequests(store, phone, nonces);
    const st = (await checkPending(store, pc, nonce)) as { state: string; code: string; pin: Pin };
    // Le serveur remplace l'aléa de l'approbateur.
    const phoneDoc = await docOf('phone');
    const pcDoc = await docOf('pc');
    const raw = store.docs.get(phoneDoc)!;
    raw[`r.${pcDoc}`] = JSON.stringify({ nonce: 'forged', commit: 'x' });
    expect((await checkPending(store, pc, nonce, st.pin)).state).toBe('waiting');
    void key;
    void profileId;
  });

  it('demande refusée', async () => {
    const store = memoryStore();
    const phone = await device('phone', 'Galaxy');
    const pc = await device('pc', 'PC');
    await createProfile(store, phone);
    const nonce = await announce(store, pc);
    const reqs = await scanRequests(store, phone, {});
    await deny(store, phone, reqs[0]);
    const s = (await checkPending(store, pc, nonce)).state;
    expect(s === 'gone' || s === 'denied').toBe(true);
  });

  it('code de secours : rejoindre sans autre appareil', async () => {
    const store = memoryStore();
    const phone = await device('phone', 'Galaxy');
    const pc = await device('pc', 'PC');
    const { profileId, key } = await createProfile(store, phone);
    const code = newRecoveryCode();
    await setRecovery(store, key, profileId, code);
    await expect(joinWithRecovery(store, pc, newRecoveryCode())).rejects.toThrow();
    const joined = await joinWithRecovery(store, pc, code);
    expect(joined.profileId).toBe(profileId);
    const idx = await readIndex(store);
    expect(idx.devices[await docOf('pc')].s).toBe('ok');
  });
});
