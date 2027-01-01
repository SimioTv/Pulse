import { useEffect, useRef, useState } from 'react';
import { openSheet, Sheet } from '../components/Sheet';
import { TopBar } from '../components/Detail';
import { Duck } from '../easter/Duck';
import { t } from '../../i18n';
import { isDesktop } from '../../platform/desktop';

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
    holder: 'Meta Platforms, Inc. and affiliates',
    url: 'https://github.com/facebook/react',
  },
  {
    name: 'Capacitor (core, android, app, network, status-bar)',
    license: 'MIT',
    holder: 'Ionic / Drifty Co.',
    url: 'https://github.com/ionic-team/capacitor',
  },
  {
    name: 'AndroidX Media3 (ExoPlayer, Session, DataSource, Database, Decoder, Container, Extractor)',
    license: 'Apache 2.0',
    holder: 'The Android Open Source Project',
    url: 'https://github.com/androidx/media',
  },
  {
    name: 'AndroidX (AppCompat, Core, Activity, Fragment, Lifecycle, SavedState, CoordinatorLayout, DrawerLayout, ViewPager, CustomView, Loader, CursorAdapter, Interpolator, VectorDrawable, Emoji2, ExifInterface, Media, WebKit, SplashScreen, Startup, Tracing, ProfileInstaller, VersionedParcelable, Arch Core, Annotation, Collection)',
    license: 'Apache 2.0',
    holder: 'The Android Open Source Project',
    url: 'https://developer.android.com/jetpack/androidx',
  },
  {
    name: 'Guava',
    license: 'Apache 2.0',
    holder: 'Google LLC',
    url: 'https://github.com/google/guava',
  },
  {
    name: 'Kotlin (bibliothèque standard), kotlinx.coroutines, kotlinx.atomicfu, JetBrains annotations',
    license: 'Apache 2.0',
    holder: 'JetBrains s.r.o. and Kotlin Programming Language contributors',
    url: 'https://github.com/JetBrains/kotlin',
  },
  {
    name: 'Apache Cordova Android (inclus dans Capacitor)',
    license: 'Apache 2.0',
    holder: 'The Apache Software Foundation',
    url: 'https://github.com/apache/cordova-android',
  },
  {
    name: 'JSpecify, Error Prone, J2ObjC (annotations)',
    license: 'Apache 2.0',
    holder: 'The JSpecify Authors, Google LLC',
    url: 'https://github.com/jspecify/jspecify',
  },
  {
    name: 'Checker Framework (annotations)',
    license: 'MIT',
    holder: 'Checker Framework developers',
    url: 'https://github.com/typetools/checker-framework',
  },
];

/** Pulse pour Windows : l'interface commune (React, Capacitor côté web) dans la coquille Tauri (Rust). */
const WINDOWS_COMPONENTS: typeof COMPONENTS = [
  COMPONENTS[0],
  {
    name: 'Capacitor (core, app, network, status-bar : partie web)',
    license: 'MIT',
    holder: 'Ionic / Drifty Co.',
    url: 'https://github.com/ionic-team/capacitor',
  },
  {
    name: 'Tauri, Wry, Tao, keyring et leurs dépendances Rust (liste complète dans les textes)',
    license: 'MIT, Apache 2.0, MPL-2.0, BSD-3-Clause, Unicode-3.0, Zlib, 0BSD, CC0, Unlicense',
    holder: 'The Tauri Programme within The Commons Conservancy et les auteurs de chaque composant',
    url: 'https://github.com/tauri-apps/tauri',
  },
];

export function LicensesPage() {
  const components = isDesktop() ? WINDOWS_COMPONENTS : COMPONENTS;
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
      <TopBar title={t('licenses.title')} color="var(--bg-elev)" />
      <header className="page-head page-head--spaced">
        <h1>{t('licenses.title')}</h1>
      </header>
      <p className="muted">{t('licenses.intro')}</p>
      <div className="settings-card">
        {components.map((c) => (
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
      <div className="settings-card">
        <button className="srow srow--btn" onClick={() => openSheet((close) => <FullTextsSheet onClose={close} />)}>
          <div className="srow__text">
            <span>{t('licenses.fullTexts')}</span>
            <small>{t('licenses.fullTextsHint')}</small>
          </div>
        </button>
      </div>
      <p className="footnote">
        {t('licenses.footBefore')}{' '}
        <span className="egg" onClick={onSecretTap}>
          {t('licenses.footWord')}
        </span>{' '}
        {t('licenses.footAfter')}
      </p>
      {duck > 0 && <Duck key={duck} onDone={() => setDuck(0)} />}
    </div>
  );
}

/** Textes complets des licences (MIT, Apache 2.0) et lignes de copyright, livrés avec l'app (aucun accès réseau). */
function FullTextsSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // Windows : l'interface commune (React, Capacitor) puis les composants Rust de l'exécutable.
    const files = isDesktop()
      ? ['./licenses/THIRD-PARTY-NOTICES.txt', './licenses/THIRD-PARTY-NOTICES-windows.txt']
      : ['./licenses/THIRD-PARTY-NOTICES.txt'];
    Promise.all(files.map((f) => fetch(f).then((r) => (r.ok ? r.text() : Promise.reject()))))
      .then((parts) => parts.join('\n\n'))
      .then((s) => live && setText(s))
      .catch(() => live && setText(''));
    return () => {
      live = false;
    };
  }, []);
  return (
    <Sheet title={t('licenses.fullTexts')} onClose={onClose}>
      {text === null ? <span className="spinner" /> : <pre className="license-text">{text}</pre>}
    </Sheet>
  );
}
