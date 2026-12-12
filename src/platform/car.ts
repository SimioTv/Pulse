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
  /** Android Auto affiche sur l'écran de la voiture (le téléphone n'est alors pas utilisé). */
  projection(): Promise<{ active: boolean }>;
  addListener(event: 'change', cb: (e: { id: string; connected: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'projection', cb: (e: { active: boolean }) => void): Promise<PluginListenerHandle>;
}

/**
 * Navigateur (développement) : deux appareils fictifs, et `window.__pulseCar(id, connecté)`
 * pour simuler une connexion pendant les essais. Jamais utilisé sur le téléphone.
 */
class PulseCarWeb implements PulseCarPlugin {
  private granted = false;
  private on = new Set<string>();
  private cbs = new Set<(e: { id: string; connected: boolean }) => void>();
  private proj = false;
  private pcbs = new Set<(e: { active: boolean }) => void>();
  constructor() {
    if (typeof window !== 'undefined') {
      (window as unknown as { __pulseCar?: (id: string, c: boolean) => void }).__pulseCar = (id, c) => {
        if (c) this.on.add(id);
        else this.on.delete(id);
        this.cbs.forEach((cb) => cb({ id, connected: c }));
      };
      (window as unknown as { __pulseAuto?: (on: boolean) => void }).__pulseAuto = (on) => {
        this.proj = on;
        this.pcbs.forEach((cb) => cb({ active: on }));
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
  async projection() {
    return { active: this.proj };
  }
  addListener(event: 'change', cb: (e: { id: string; connected: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'projection', cb: (e: { active: boolean }) => void): Promise<PluginListenerHandle>;
  async addListener(event: string, cb: (e: never) => void): Promise<PluginListenerHandle> {
    const set = (event === 'projection' ? this.pcbs : this.cbs) as Set<(e: never) => void>;
    set.add(cb);
    return { remove: async () => void set.delete(cb) };
  }
}

export const PulseCar = registerPlugin<PulseCarPlugin>('PulseCar', { web: () => new PulseCarWeb() });
