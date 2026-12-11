import { useSyncExternalStore } from 'react';
import { PulseCar, type CarDevice } from '../platform/car';
import { vaultGet, vaultSet } from '../platform/vault';

/**
 * Mode voiture : il s'ouvre quand un appareil Bluetooth déclaré « voiture » dans les réglages se connecte,
 * et reste ouvert jusqu'à sa déconnexion (pas de bouton pour le quitter : on ne le ferme pas en roulant).
 * La liste des appareils choisis (adresse + nom) est rangée dans le coffre chiffré.
 */

export interface SavedCarDevice {
  id: string;
  name: string;
}

const VAULT_NAME = 'carDevices';
const connected = new Set<string>();
let state = { active: false, device: null as string | null, version: 0 };
const subs = new Set<() => void>();

function chosen(): SavedCarDevice[] {
  const v = vaultGet<SavedCarDevice[]>(VAULT_NAME);
  return Array.isArray(v) ? v.filter((d) => d && typeof d.id === 'string' && typeof d.name === 'string') : [];
}

function update() {
  const linked = chosen().find((d) => connected.has(d.id));
  state = { active: !!linked, device: linked?.name ?? null, version: state.version + 1 };
  subs.forEach((s) => s());
}

let started = false;
export async function initCarMode() {
  if (started) return;
  started = true;
  try {
    await PulseCar.addListener('change', (e) => {
      if (e.connected) connected.add(e.id);
      else connected.delete(e.id);
      update();
    });
    await refreshConnected();
  } catch {
    /* module indisponible */
  }
}

/** Relit les connexions (au retour au premier plan : l'app a pu manquer un événement). */
export async function refreshConnected() {
  try {
    const { ids } = await PulseCar.connected();
    connected.clear();
    ids.forEach((id) => connected.add(id));
  } catch {
    /* ignore */
  }
  update();
}

export function useCarMode() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  ).active;
}

/** Nom de l'appareil « voiture » connecté (affiché dans le mode voiture). */
export function useCarDevice() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  ).device;
}

export function useCarDevices() {
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state.version,
  );
  return chosen();
}

export function toggleCarDevice(device: CarDevice) {
  const list = chosen();
  const next = list.some((d) => d.id === device.id)
    ? list.filter((d) => d.id !== device.id)
    : [...list, { id: device.id, name: device.name }];
  vaultSet(VAULT_NAME, next);
  void refreshConnected();
}

export { PulseCar };
