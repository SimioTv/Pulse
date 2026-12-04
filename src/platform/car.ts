import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Appareils Bluetooth pour le mode voiture (côté natif : PulseCarPlugin).
 * Seuls les appareils déjà appairés sont lus ; aucune recherche, aucune localisation.
 */
export interface CarDevice {
  /** Adresse Bluetooth de l'appareil. */
  id: string;
  name: string;
  /** L'appareil se présente comme audio de voiture ou kit mains libres. */
  car: boolean;
}

export interface PulseCarPlugin {
  access(): Promise<{ granted: boolean }>;
  requestAccess(): Promise<{ granted: boolean }>;
  devices(): Promise<{ devices: CarDevice[] }>;
  connected(): Promise<{ ids: string[] }>;
  addListener(event: 'change', cb: (e: { id: string; connected: boolean }) => void): Promise<PluginListenerHandle>;
}

/**
 * Navigateur (développement) : deux appareils fictifs, et `window.__pulseCar(id, connecté)`
 * pour simuler une connexion pendant les essais. Jamais utilisé sur le téléphone.
 */
class PulseCarWeb implements PulseCarPlugin {
  private granted = false;
  private on = new Set<string>();
  private cbs = new Set<(e: { id: string; connected: boolean }) => void>();
  constructor() {
    if (typeof window !== 'undefined') {
      (window as unknown as { __pulseCar?: (id: string, c: boolean) => void }).__pulseCar = (id, c) => {
        if (c) this.on.add(id);
        else this.on.delete(id);
        this.cbs.forEach((cb) => cb({ id, connected: c }));
      };
    }
  }
  async access() {
    return { granted: this.granted };
  }
  async requestAccess() {
    this.granted = true;
    return { granted: true };
  }
  async devices() {
    return {
      devices: this.granted
        ? [
            { id: '00:11:22:33:44:55', name: 'Autoradio', car: true },
            { id: '66:77:88:99:AA:BB', name: 'Casque', car: false },
          ]
        : [],
    };
  }
  async connected() {
    return { ids: [...this.on] };
  }
  async addListener(_e: 'change', cb: (e: { id: string; connected: boolean }) => void): Promise<PluginListenerHandle> {
    this.cbs.add(cb);
    return { remove: async () => void this.cbs.delete(cb) };
  }
}

export const PulseCar = registerPlugin<PulseCarPlugin>('PulseCar', { web: () => new PulseCarWeb() });
