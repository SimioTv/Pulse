import { registerPlugin } from '@capacitor/core';
import { invoke, isDesktop } from './desktop';

export interface SecureStorePlugin {
  get(opts: { key: string }): Promise<{ value: string | null }>;
  set(opts: { key: string; value: string }): Promise<void>;
  remove(opts: { key: string }): Promise<void>;
}

/**
 * Repli navigateur (développement de l'interface) : sessionStorage.
 * Rien n'est conservé après fermeture de l'onglet.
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

/**
 * Windows : Gestionnaire d'identification, chiffré par DPAPI pour la session de l'utilisateur
 * (commandes secure_* de la coquille Tauri).
 */
class SecureStoreDesktop implements SecureStorePlugin {
  async get({ key }: { key: string }) {
    return { value: await invoke<string | null>('secure_get', { key }) };
  }
  async set({ key, value }: { key: string; value: string }) {
    await invoke<void>('secure_set', { key, value });
  }
  async remove({ key }: { key: string }) {
    await invoke<void>('secure_remove', { key });
  }
}

export const SecureStore = registerPlugin<SecureStorePlugin>('SecureStore', {
  web: () => (isDesktop() ? new SecureStoreDesktop() : new SecureStoreWeb()),
});
