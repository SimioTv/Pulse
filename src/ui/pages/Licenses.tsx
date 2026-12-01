import { useRef, useState } from 'react';
import { TopBar } from '../components/Detail';
import { Duck } from '../easter/Duck';

const TAPS_NEEDED = 10;
const TAP_WINDOW_MS = 2000; // au-delà de 2 s entre deux appuis, on recommence à compter

/**
 * Composants tiers intégrés à l'application et leurs licences.
 * Les outils qui servent uniquement à la construction (Vite, TypeScript…) ne sont pas livrés dans l'app.
 */
const COMPONENTS: { name: string; license: string; holder: string; url: string }[] = [
  {
    name: 'React, React DOM',
    license: 'MIT',
    holder: 'Meta Platforms, Inc. et ses affiliés',
    url: 'https://github.com/facebook/react',
  },
  {
    name: 'Capacitor (core, android, app, network, status-bar)',
    license: 'MIT',
    holder: 'Ionic / Drifty Co.',
    url: 'https://github.com/ionic-team/capacitor',
  },
  {
    name: 'AndroidX Media3 (ExoPlayer, Session, HLS)',
    license: 'Apache 2.0',
    holder: 'The Android Open Source Project',
    url: 'https://github.com/androidx/media',
  },
  {
    name: 'AndroidX (AppCompat, Core, SplashScreen)',
    license: 'Apache 2.0',
    holder: 'The Android Open Source Project',
    url: 'https://developer.android.com/jetpack/androidx',
  },
  { name: 'Guava', license: 'Apache 2.0', holder: 'Google LLC', url: 'https://github.com/google/guava' },
];

export function LicensesPage() {
  const taps = useRef({ count: 0, last: 0 });
  const [duck, setDuck] = useState(0);

  const onSecretTap = () => {
    const now = Date.now();
    const t = taps.current;
    t.count = now - t.last > TAP_WINDOW_MS ? 1 : t.count + 1;
    t.last = now;
    if (t.count >= TAPS_NEEDED && !duck) {
      t.count = 0;
      setDuck(now);
    }
  };

  return (
    <div className="page page--settings">
      <TopBar title="Licences" color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>Licences</h1>
      </header>
      <p className="muted">
        Pulse utilise les composants open source suivants. Le texte complet de chaque licence est disponible à l’adresse
        indiquée.
      </p>
      <div className="settings-card">
        {COMPONENTS.map((c) => (
          <div key={c.name} className="srow">
            <div className="srow__text">
              <span>{c.name}</span>
              <small>
                {c.license} · {c.holder}
                <br />
                {c.url}
              </small>
            </div>
          </div>
        ))}
      </div>
      <p className="footnote">
        Pulse est une application indépendante. Elle n’est affiliée ni au projet Jellyfin, ni à aucun autre lecteur de
        musique. Jellyfin est un logiciel{' '}
        <span className="egg" onClick={onSecretTap}>
          libre
        </span>{' '}
        distinct, utilisé ici via son API publique.
      </p>
      {duck > 0 && <Duck key={duck} onDone={() => setDuck(0)} />}
    </div>
  );
}
