import { useSyncExternalStore } from 'react';
import { PulseCar, type CarDevice } from '../platform/car';
import { vaultGet, vaultSet } from '../platform/vault';

/**
 * Mode voiture : il s'ouvre quand un appareil Bluetooth déclaré « voiture » dans les réglages se connecte,
 * et reste ouvert jusqu'à sa déconnexion. On peut le mettre en pause (appui long de 2 s, difficile à faire
 * par mégarde en roulant) : la pause ne change aucun réglage et prend fin à la déconnexion de l'appareil.
 * Pendant qu'Android Auto affiche sur l'écran de la voiture, le mode voiture reste fermé (le téléphone
 * ne sert pas) ; il s'ouvre de nouveau avec le Bluetooth seul.
 * La liste des appareils choisis (adresse + nom) est rangée dans le coffre chiffré.
 */

export interface SavedCarDevice {
  id: string;
  name: string;
}

const VAULT_NAME = 'carDevices';
const POLL_MS = 20_000;
const connected = new Set<string>();
let state = { active: false, paused: false, device: null as string | null, version: 0 };
let paused = false;
let projection = false;
const subs = new Set<() => void>();

function chosen(): SavedCarDevice[] {
  const v = vaultGet<SavedCarDevice[]>(VAULT_NAME);
  return Array.isArray(v) ? v.filter((d) => d && typeof d.id === 'string' && typeof d.name === 'string') : [];
}

function update(force = false) {
  const linked = chosen().find((d) => connected.has(d.id));
  const device = linked?.name ?? null;
  if (!linked) paused = false;
  const active = !!linked && !paused && !projection;
  const shownPaused = paused && !projection;
  if (!force && state.version > 0 && state.active === active && state.paused === shownPaused && state.device === device)
    return;
  state = { active, paused: shownPaused, device, version: state.version + 1 };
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
    await PulseCar.addListener('projection', (e) => {
      projection = e.active === true;
      update();
    });
    await refreshConnected();
  } catch {
    /* module indisponible */
  }
  // Filet de sécurité : relecture toutes les 20 s tant que Pulse est affiché et qu'un appareil est choisi
  // (un événement Bluetooth peut être manqué, par exemple pendant que l'app était en pause).
  setInterval(() => {
    if (document.visibilityState === 'visible' && chosen().length) void refreshConnected();
  }, POLL_MS);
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
  try {
    projection = (await PulseCar.projection()).active === true;
  } catch {
    /* module ancien : pas d'information Android Auto */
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

/** Met le mode voiture en pause jusqu'à la déconnexion de l'appareil (aucun réglage modifié). */
export function pauseCarMode() {
  paused = true;
  update(true);
}

export function resumeCarMode() {
  paused = false;
  update(true);
}

/** Nom de l'appareil quand le mode voiture est en pause (pour proposer d'y revenir), sinon null. */
export function useCarPaused() {
  const s = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  );
  return s.paused ? s.device : null;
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
  update(true);
  void refreshConnected();
}

export { PulseCar };
