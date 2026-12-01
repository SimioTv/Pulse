import { registerPlugin } from '@capacitor/core';

export interface SecureStorePlugin {
  get(opts: { key: string }): Promise<{ value: string | null }>;
  set(opts: { key: string; value: string }): Promise<void>;
  remove(opts: { key: string }): Promise<void>;
}

/**
 * Repli navigateur (développement / future version de bureau) : sessionStorage.
 * Rien n'est conservé après fermeture de l'onglet ; une version de bureau devra utiliser
 * le coffre du système (Windows Credential Manager, Trousseau macOS).
 */
class SecureStoreWeb implements SecureStorePlugin {
  async get({ key }: { key: string }) {
    try {
      return { value: sessionStorage.getItem(`secure:${key}`) };
    } catch {
      return { value: null };
    }
  }
  async set({ key, value }: { key: string; value: string }) {
    try {
      sessionStorage.setItem(`secure:${key}`, value);
    } catch {
      /* ignore */
    }
  }
  async remove({ key }: { key: string }) {
    try {
      sessionStorage.removeItem(`secure:${key}`);
    } catch {
      /* ignore */
    }
  }
}

export const SecureStore = registerPlugin<SecureStorePlugin>('SecureStore', {
  web: () => new SecureStoreWeb(),
});
