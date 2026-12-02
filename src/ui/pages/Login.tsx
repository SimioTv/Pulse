import { useEffect, useRef, useState, type FormEvent } from 'react';
import wordmark from '../assets/pulse-wordmark.png';
import { useAuth } from '../../state/auth';
import { SCHEME_PREFIX, tidyServerInput } from '../../core/jellyfin/client';
import { t } from '../../i18n';

const LAST_SERVER = 'pulse.lastServer';

export function LoginPage() {
  const { login, probe, quickConnect } = useAuth();
  const [server, setServer] = useState(() => localStorage.getItem(LAST_SERVER) || SCHEME_PREFIX);
  const [serverInfo, setServerInfo] = useState<{
    url: string;
    name: string;
    version: string;
    quickConnect: boolean;
  } | null>(null);
  const [qcCode, setQcCode] = useState<string | null>(null);
  const qcAbort = useRef<AbortController | null>(null);

  // Quitter l'écran (ou changer de serveur) arrête l'attente Quick Connect.
  useEffect(() => () => qcAbort.current?.abort(), []);

  const startQuickConnect = async () => {
    if (!serverInfo) return;
    qcAbort.current?.abort();
    const ctrl = new AbortController();
    qcAbort.current = ctrl;
    setError(null);
    setQcCode('');
    try {
      await quickConnect(serverInfo.url, (code) => setQcCode(code), ctrl.signal);
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setError((err as Error).message);
        setQcCode(null);
      }
    }
  };

  const cancelQuickConnect = () => {
    qcAbort.current?.abort();
    setQcCode(null);
  };
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitServer = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const info = await probe(server);
      setServerInfo(info);
      localStorage.setItem(LAST_SERVER, info.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!serverInfo) return;
    setBusy(true);
    setError(null);
    try {
      await login(serverInfo.url, user.trim(), password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="login__brand">
        <img src={wordmark} alt="Pulse" className="login__logo" />
        <p>{t('login.tagline')}</p>
      </div>

      {!serverInfo ? (
        <form className="login__form" onSubmit={submitServer}>
          <label>
            <span>{t('login.server')}</span>
            <input
              type="text"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t('login.serverPlaceholder')}
              aria-describedby="server-hint"
              value={server}
              onChange={(e) => setServer(tidyServerInput(e.target.value))}
              onFocus={(e) => {
                // Caret after "https://" so the user types the domain straight away.
                const input = e.currentTarget;
                requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
              }}
            />
          </label>
          <p className="login__hint" id="server-hint">
            🔒 {t('login.httpsOnly')}
          </p>
          {error && <p className="login__error">{error}</p>}
          <button className="pill pill--primary" disabled={busy}>
            {busy ? t('login.connecting') : t('login.continue')}
          </button>
        </form>
      ) : qcCode !== null ? (
        <div className="login__form qc">
          <p className="qc__title">{t('quick.title')}</p>
          <p className="qc__code" aria-live="polite">
            {qcCode ? qcCode : <span className="spinner" />}
          </p>
          <ol className="qc__steps">
            <li>{t('quick.step1')}</li>
            <li>{t('quick.step2')}</li>
            <li>{t('quick.step3')}</li>
          </ol>
          {qcCode && (
            <p className="qc__waiting">
              <span className="spinner spinner--sm" /> {t('quick.waiting')}
            </p>
          )}
          <button type="button" className="pill" onClick={cancelQuickConnect}>
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <form className="login__form" onSubmit={submitLogin}>
          <button
            type="button"
            className="login__server"
            onClick={() => {
              cancelQuickConnect();
              setServerInfo(null);
            }}
          >
            <strong>{serverInfo.name}</strong>
            <span>
              {new URL(serverInfo.url).host} · Jellyfin {serverInfo.version} · {t('login.change')}
            </span>
          </button>
          <label>
            <span>{t('login.username')}</span>
            <input
              autoComplete="username"
              autoCapitalize="off"
              autoCorrect="off"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              required
            />
          </label>
          <label>
            <span>{t('login.password')}</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p className="login__error">{error}</p>}
          <button className="pill pill--primary" disabled={busy || !user.trim()}>
            {busy ? t('login.connecting') : t('login.signIn')}
          </button>
          {serverInfo.quickConnect && (
            <>
              <p className="login__or">{t('quick.or')}</p>
              <button type="button" className="pill" onClick={() => void startQuickConnect()}>
                {t('quick.button')}
              </button>
            </>
          )}
        </form>
      )}
    </div>
  );
}
