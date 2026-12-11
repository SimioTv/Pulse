import { flush as flushVault } from '../platform/vault';
import { clearSavedSession } from './player';
import { resetTaste } from './taste';
import { flushJournal, setJournalAccount } from './journal';
import { startSync, stopSync } from './sync';
import { startLive, stopLive } from './live';
import { startRemoteHost, stopRemoteHost } from './remoteHost';
import { leaveRemote } from './remote';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ApiError,
  JellyfinClient,
  authenticate,
  authenticateQuickConnect,
  getPublicInfo,
  normalizeServerUrl,
  quickConnectAuthorized,
  quickConnectEnabled,
  quickConnectInitiate,
} from '../core/jellyfin/client';
import { t } from '../i18n';
import type { Session } from '../core/jellyfin/types';
import { NativePlayer } from '../platform/player';
import { SecureStore } from '../platform/secureStore';
import { clearCache } from './cache';
import { lockToServer } from '../platform/csp';
import { accountKey, recoverOrphans, setDownloadsAccount } from './downloads';

const SESSION_KEY = 'session';
const DEVICE_KEY = 'deviceId';

interface AuthCtx {
  status: 'loading' | 'signedOut' | 'signedIn';
  client: JellyfinClient | null;
  login(server: string, user: string, password: string): Promise<void>;
  /** Quick Connect : affiche le code via onCode, attend l'autorisation, puis connecte. */
  quickConnect(server: string, onCode: (code: string) => void, signal: AbortSignal): Promise<void>;
  logout(): Promise<void>;
  probe(server: string): Promise<{ url: string; name: string; version: string; quickConnect: boolean }>;
}

const Ctx = createContext<AuthCtx | null>(null);

async function getDeviceId() {
  const { value } = await SecureStore.get({ key: DEVICE_KEY });
  if (value) return value;
  const id =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.set({ key: DEVICE_KEY, value: id });
  return id;
}

async function configureNative(client: JellyfinClient | null) {
  try {
    if (client) {
      await NativePlayer.configure({
        serverUrl: client.session.serverUrl,
        authHeader: client.auth,
        userId: client.session.userId,
        deviceId: client.session.deviceId,
      });
    } else {
      await NativePlayer.configure({});
    }
  } catch (e) {
    console.warn('configure natif', e);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthCtx['status']>('loading');
  const [client, setClient] = useState<JellyfinClient | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { value } = await SecureStore.get({ key: SESSION_KEY });
        if (!value) {
          setStatus('signedOut');
          return;
        }
        const session = JSON.parse(value) as Session;
        const c = new JellyfinClient(session);
        lockToServer(session.serverUrl);
        await configureNative(c);
        setDownloadsAccount(accountKey(session.serverUrl, session.userId));
        setJournalAccount(accountKey(session.serverUrl, session.userId));
        setClient(c);
        setStatus('signedIn');
        void recoverOrphans(c);
        void startSync(c, accountKey(session.serverUrl, session.userId));
        startRemoteHost(c);
        startLive(c);
        // Vérification en arrière-plan : on ne bloque pas l'ouverture hors ligne.
        c.validate().catch(async (e) => {
          if (e instanceof ApiError && e.status === 401) {
            await SecureStore.remove({ key: SESSION_KEY });
            await configureNative(null);
            setClient(null);
            setStatus('signedOut');
          }
        });
      } catch {
        setStatus('signedOut');
      }
    })();
  }, []);

  const probe = useCallback(async (server: string) => {
    const url = normalizeServerUrl(server);
    const info = await getPublicInfo(url);
    const quickConnect = await quickConnectEnabled(url, await getDeviceId());
    return { url, name: info.ServerName, version: info.Version, quickConnect };
  }, []);

  /** Termine une connexion réussie (mot de passe ou Quick Connect). */
  const finish = useCallback(
    async (
      url: string,
      info: { ServerName: string },
      r: { token: string; userId: string; userName: string },
      deviceId: string,
    ) => {
      const session: Session = {
        serverUrl: url,
        serverName: info.ServerName,
        userId: r.userId,
        userName: r.userName,
        token: r.token,
        deviceId,
      };
      await SecureStore.set({ key: SESSION_KEY, value: JSON.stringify(session) });
      const c = new JellyfinClient(session);
      lockToServer(session.serverUrl);
      await configureNative(c);
      setDownloadsAccount(accountKey(session.serverUrl, session.userId));
      setJournalAccount(accountKey(session.serverUrl, session.userId));
      setClient(c);
      setStatus('signedIn');
      void recoverOrphans(c);
      void startSync(c, accountKey(session.serverUrl, session.userId));
      startRemoteHost(c);
      startLive(c);
    },
    [],
  );

  const login = useCallback(
    async (server: string, user: string, password: string) => {
      const url = normalizeServerUrl(server);
      const info = await getPublicInfo(url);
      const deviceId = await getDeviceId();
      await finish(url, info, await authenticate(url, user, password, deviceId), deviceId);
    },
    [finish],
  );

  const quickConnect = useCallback(
    async (server: string, onCode: (code: string) => void, signal: AbortSignal) => {
      const url = normalizeServerUrl(server);
      const info = await getPublicInfo(url);
      const deviceId = await getDeviceId();
      const { secret, code } = await quickConnectInitiate(url, deviceId);
      onCode(code);
      // Le code reste valable une dizaine de minutes côté Jellyfin : on vérifie toutes les 3 s.
      const deadline = Date.now() + 10 * 60_000;
      while (!signal.aborted) {
        await new Promise((res) => setTimeout(res, 3000));
        if (signal.aborted) return;
        if (Date.now() > deadline) throw new Error(t('quick.expired'));
        if (await quickConnectAuthorized(url, deviceId, secret)) {
          await finish(url, info, await authenticateQuickConnect(url, secret, deviceId), deviceId);
          return;
        }
      }
    },
    [finish],
  );

  const logout = useCallback(async () => {
    try {
      await NativePlayer.stop();
    } catch {
      /* ignore */
    }
    stopRemoteHost();
    stopLive();
    leaveRemote();
    stopSync();
    if (client) await client.logout();
    await SecureStore.remove({ key: SESSION_KEY });
    await configureNative(null);
    clearCache();
    clearSavedSession();
    resetTaste();
    await flushJournal();
    setJournalAccount(undefined);
    await flushVault();
    setClient(null);
    setStatus('signedOut');
    // Repart d'une page neuve (politique de sécurité, mémoire, état de l'interface).
    location.reload();
  }, [client]);

  const value = useMemo(
    () => ({ status, client, login, quickConnect, logout, probe }),
    [status, client, login, quickConnect, logout, probe],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider manquant');
  return c;
}

/** Client garanti (à utiliser uniquement dans les écrans connectés). */
export function useClient() {
  const { client } = useAuth();
  if (!client) throw new Error('Non connecté');
  return client;
}
