import { useEffect, useSyncExternalStore } from 'react';
import { portalCapabilities, type PortalCaps } from '../core/portal';
import { useClient } from './auth';

/**
 * Ce que le serveur permet de demander, relu au démarrage et au retour au premier plan.
 * Tant que la réponse n'est pas arrivée (ou si Portal est absent), rien n'est affiché.
 */
let caps: PortalCaps | null = null;
let loadedFor = '';
let inflight: Promise<void> | null = null;
const subs = new Set<() => void>();

export async function refreshPortal(client: Parameters<typeof portalCapabilities>[0]) {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      caps = await portalCapabilities(client);
    } catch {
      /* état précédent conservé (réseau coupé) */
    } finally {
      loadedFor = client.session.serverUrl + client.session.userId;
      inflight = null;
      subs.forEach((s) => s());
    }
  })();
  return inflight;
}

export function usePortal() {
  const client = useClient();
  const value = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => caps,
  );
  useEffect(() => {
    if (loadedFor !== client.session.serverUrl + client.session.userId) void refreshPortal(client);
  }, [client]);
  return {
    caps: value,
    /** Demandes de musique proposées : Portal présent, service relié et joignable, droit accordé. */
    music: !!value?.Music?.Enabled,
  };
}
