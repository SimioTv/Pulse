import { Network } from '@capacitor/network';
import { useSyncExternalStore } from 'react';

/** Type de connexion courant, pour choisir la qualité (Wi-Fi / données mobiles) et le mode hors ligne. */
let status: { connected: boolean; type: string } = { connected: navigator.onLine, type: 'unknown' };
const subs = new Set<() => void>();

function set(next: { connected: boolean; type: string }) {
  if (next.connected === status.connected && next.type === status.type) return;
  status = next;
  subs.forEach((s) => s());
}

export async function initNetwork() {
  try {
    const s = await Network.getStatus();
    set({ connected: s.connected, type: s.connectionType });
    await Network.addListener('networkStatusChange', (n) => set({ connected: n.connected, type: n.connectionType }));
  } catch {
    window.addEventListener('online', () => set({ connected: true, type: status.type }));
    window.addEventListener('offline', () => set({ connected: false, type: 'none' }));
  }
}

export function isCellular() {
  return status.type === 'cellular';
}

export function isOnline() {
  return status.connected;
}

export function useNetwork() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => status,
  );
}
