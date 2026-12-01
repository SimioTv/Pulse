import { useState, type FormEvent } from 'react';
import wordmark from '../assets/pulse-wordmark.png';
import { useAuth } from '../../state/auth';
import { SCHEME_PREFIX, tidyServerInput } from '../../core/jellyfin/client';

const LAST_SERVER = 'pulse.lastServer';

export function LoginPage() {
  const { login, probe } = useAuth();
  const [server, setServer] = useState(() => localStorage.getItem(LAST_SERVER) || SCHEME_PREFIX);
  const [serverInfo, setServerInfo] = useState<{ url: string; name: string; version: string } | null>(null);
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
        <p>Ta musique Jellyfin, partout.</p>
      </div>

      {!serverInfo ? (
        <form className="login__form" onSubmit={submitServer}>
          <label>
            <span>Adresse du serveur</span>
            <input
              type="text"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://jellyfin.mondomaine.fr"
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
            🔒 Connexion HTTPS uniquement.
          </p>
          {error && <p className="login__error">{error}</p>}
          <button className="pill pill--primary" disabled={busy}>
            {busy ? 'Connexion…' : 'Continuer'}
          </button>
        </form>
      ) : (
        <form className="login__form" onSubmit={submitLogin}>
          <button type="button" className="login__server" onClick={() => setServerInfo(null)}>
            <strong>{serverInfo.name}</strong>
            <span>
              {new URL(serverInfo.url).host} · Jellyfin {serverInfo.version} · modifier
            </span>
          </button>
          <label>
            <span>Nom d’utilisateur</span>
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
            <span>Mot de passe</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p className="login__error">{error}</p>}
          <button className="pill pill--primary" disabled={busy || !user.trim()}>
            {busy ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
      )}
    </div>
  );
}
