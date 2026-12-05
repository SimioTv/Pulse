import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Android : vérification en arrière-plan des demandes d'appareils (SyncWatch.java), avec notification locale.
 * Ailleurs (Windows, navigateur) : rien — l'app vérifie elle-même tant qu'elle est ouverte.
 */
interface SyncWatchPlugin {
  configure(o: { enabled: boolean; doc?: string }): Promise<void>;
  canNotify(): Promise<{ granted: boolean }>;
  requestNotify(): Promise<{ granted: boolean }>;
}

const plugin = registerPlugin<SyncWatchPlugin>('SyncWatch');

/** Pulse n'est publié en natif (Capacitor) que pour Android. */
export const backgroundWatchAvailable = () => Capacitor.isNativePlatform();

export async function configureWatch(enabled: boolean, doc?: string) {
  if (!backgroundWatchAvailable()) return;
  await plugin.configure({ enabled, doc }).catch(() => undefined);
}

export async function canNotify() {
  if (!backgroundWatchAvailable()) return false;
  return (await plugin.canNotify().catch(() => ({ granted: false }))).granted;
}

export async function requestNotify() {
  if (!backgroundWatchAvailable()) return false;
  return (await plugin.requestNotify().catch(() => ({ granted: false }))).granted;
}
