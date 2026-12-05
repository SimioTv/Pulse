import { useSyncExternalStore } from 'react';
import { NativePlayer } from '../platform/player';

/**
 * Volume de Pulse sur Windows (0 à 1), partagé entre la barre de lecture et la télécommande.
 * Sur le téléphone, ce sont les touches de volume : ce module n'y est pas utilisé.
 */
const KEY = 'pulse.volume';

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    const v = Number(raw);
    return raw !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
  } catch {
    return 1;
  }
}

let volume = read();
let applied = false;
const subs = new Set<() => void>();

export function getVolume() {
  return volume;
}

export function setVolume(v: number) {
  const next = Math.min(1, Math.max(0, Number.isFinite(v) ? v : volume));
  applied = true;
  void NativePlayer.setVolume?.({ value: next });
  if (next === volume) return;
  volume = next;
  try {
    localStorage.setItem(KEY, String(next));
  } catch {
    /* ignore */
  }
  subs.forEach((s) => s());
}

export function useVolume() {
  if (!applied) setVolume(volume);
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => volume,
  );
}
