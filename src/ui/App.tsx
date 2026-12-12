import { RecapOnLaunch } from './components/RecapOnLaunch';
import { RemoteFull, RemoteHostBridge, RemoteMini } from './components/Remote';
import { useRemote } from '../state/remote';
import { RecapPage } from './pages/Recap';
import { CarMode } from './components/CarMode';
import { initCarMode, refreshConnected, useCarMode } from '../state/car';
import { flushJournal } from '../state/journal';
import { flush as flushVault } from '../platform/vault';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { FullPlayer, MiniPlayer, QueueSheet } from './components/Player';
import { LyricsSheet } from './components/Lyrics';
import { Sidebar } from './desktop/Sidebar';
import { DesktopTopBar } from './desktop/TopBar';
import { isDesktop } from '../platform/desktop';
import { PlayerBar, type Panel } from './desktop/PlayerBar';
import { useWideLayout } from './desktop/layout';
import { useDesktopShortcuts } from './desktop/shortcuts';
import { TrackMenuHost } from './components/TrackMenu';
import { closeTopOverlay } from './overlays';
import { SheetHost } from './components/Sheet';
import { useElastic } from './elastic';
import { initNetwork } from '../platform/network';
import { refreshSystemInfo } from '../platform/systemUi';
import { AlbumPage } from './pages/Album';
import { BrowseArtistsPage, GenrePage } from './pages/Browse';
import { LikedPage } from './pages/Liked';
import { ArtistPage } from './pages/Artist';
import { HomePage } from './pages/Home';
import { LibraryPage } from './pages/Library';
import { LoginPage } from './pages/Login';
import { PlaylistPage } from './pages/Playlist';
import { PlaylistEditPage } from './pages/PlaylistEdit';
import { SearchPage } from './pages/Search';
import { SettingsPage } from './pages/Settings';
import { AppearancePage } from './pages/Appearance';
import { LicensesPage } from './pages/Licenses';
import { goBack, parse, useHash, type Route } from './router';
import { AuthProvider, useAuth } from '../state/auth';
import { initDownloads } from '../state/downloads';
import { PlayerProvider, usePlayer } from '../state/player';
import { useToast } from '../state/toast';
import { BrandMark } from './components/Brand';
import { WhatsNewOnUpdate } from './components/WhatsNew';
import { t } from '../i18n';

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'search':
      return <SearchPage />;
    case 'library':
      return <LibraryPage tab={route.tab} />;
    case 'album':
      return <AlbumPage id={route.id} />;
    case 'artist':
      return <ArtistPage id={route.id} />;
    case 'playlist':
      return <PlaylistPage id={route.id} />;
    case 'playlistEdit':
      return <PlaylistEditPage id={route.id} />;
    case 'settings':
      return <SettingsPage section={route.section} />;
    case 'appearance':
      return <AppearancePage />;
    case 'licenses':
      return <LicensesPage />;
    case 'liked':
      return <LikedPage />;
    case 'browseArtists':
      return <BrowseArtistsPage />;
    case 'recap':
      return <RecapPage period={route.period} />;
    case 'genre':
      return <GenrePage id={route.id} name={route.title} />;
    default:
      return <HomePage />;
  }
}

function Toast() {
  const t = useToast();
  if (!t) return null;
  return (
    <div className="toast" key={t.id} role="status">
      {t.text}
    </div>
  );
}

const scrollPositions = new Map<string, number>();

function Shell() {
  const hash = useHash();
  const route = parse(hash);
  const { current } = usePlayer();
  const [fullOpen, setFullOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const prevHash = useRef(hash);

  useEffect(() => {
    void initDownloads();
  }, []);

  // Clavier ouvert : le mini-lecteur et les onglets s'effacent pour laisser la place aux résultats.
  useEffect(() => {
    let full = window.innerHeight;
    const editing = () => {
      const el = document.activeElement;
      return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
    };
    const update = () => {
      const h = window.visualViewport?.height ?? window.innerHeight;
      if (!editing()) full = Math.max(full, window.innerHeight);
      const open = editing() && h < full * 0.8;
      document.documentElement.toggleAttribute('data-keyboard', open);
    };
    const onRotate = () => {
      full = window.innerHeight;
      update();
    };
    window.visualViewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', onRotate);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', () => setTimeout(update, 50));
    return () => {
      window.visualViewport?.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', onRotate);
      document.removeEventListener('focusin', update);
    };
  }, []);

  useElastic(contentRef, { refresh: true });

  // Mémorise / restaure la position de défilement de chaque page.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const restore = scrollPositions.get(hash) ?? 0;
    el.scrollTop = restore;
    // Les pages en cache se dessinent tout de suite ; on réessaie après le rendu.
    const t = setTimeout(() => (el.scrollTop = restore), 60);
    prevHash.current = hash;
    return () => clearTimeout(t);
  }, [hash]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const onScroll = () => scrollPositions.set(prevHash.current, el.scrollTop);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  const carMode = useCarMode();
  useEffect(() => void initCarMode(), []);
  const closeFull = useCallback(() => setFullOpen(false), []);
  const openFull = useCallback(() => setFullOpen(true), []);
  // Windows, fenêtre large : colonne de gauche, barre de lecture, panneau facultatif à droite.
  // La zone de contenu reste le premier enfant dans les deux dispositions (pas de remontage).
  const wide = useWideLayout();
  const remote = useRemote();
  const [panel, setPanel] = useState<Panel>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  useDesktopShortcuts();

  return (
    <div
      className={`app ${current ? 'has-player' : ''} ${wide ? 'app--wide' : ''} ${wide && panel && current ? 'has-panel' : ''} ${isDesktop() ? 'app--framed' : ''}`}
    >
      {isDesktop() && <DesktopTopBar />}
      <main className="content" ref={contentRef}>
        <Page key={hash} route={route} />
      </main>
      {wide ? (
        <>
          <Sidebar />
          {panel && current && (
            <aside className="side-panel" aria-label={panel === 'queue' ? t('player.queue') : t('lyrics.title')}>
              {panel === 'queue' ? (
                <QueueSheet closing={false} onClose={closePanel} />
              ) : (
                <LyricsSheet onClose={closePanel} />
              )}
            </aside>
          )}
          <PlayerBar panel={panel} onPanel={setPanel} onExpand={openFull} />
        </>
      ) : (
        <div className="dock">
          {remote.target ? <RemoteMini onOpen={openFull} /> : <MiniPlayer onOpen={openFull} />}
          <BottomNav />
        </div>
      )}
      {remote.target && !wide ? (
        <RemoteFull open={fullOpen} onClose={closeFull} />
      ) : (
        <FullPlayer open={fullOpen} onClose={closeFull} wide={wide} />
      )}
      {carMode && <CarMode />}
      <TrackMenuHost />
      <SheetHost />
      <Toast />
      <WhatsNewOnUpdate />
      <RecapOnLaunch />
      <RemoteHostBridge />
    </div>
  );
}

function Root() {
  const { status } = useAuth();
  if (status === 'loading') {
    return (
      <div className="splash">
        <BrandMark alt="Pulse" />
        <span className="spinner" />
      </div>
    );
  }
  if (status === 'signedOut') {
    return (
      <>
        <LoginPage />
        <Toast />
      </>
    );
  }
  return (
    <PlayerProvider>
      <Shell />
    </PlayerProvider>
  );
}

export default function App() {
  useEffect(() => {
    void initNetwork();
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // Fond d'écran ou mode sombre changés pendant que Pulse était en arrière-plan.
    const resume = CapApp.addListener('resume', () => {
      void refreshSystemInfo();
      void refreshConnected();
    });
    // Passage en arrière-plan : le journal d'écoute et le coffre sont écrits tout de suite.
    const pause = CapApp.addListener('pause', () => {
      void flushJournal();
      void flushVault();
    });

    // Bouton Retour Android : ferme ce qui est ouvert, sinon revient en arrière,
    // sinon met l'app en arrière-plan (la musique continue).
    const sub = CapApp.addListener('backButton', () => {
      if (closeTopOverlay()) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && active.tagName === 'INPUT') {
        active.blur();
        return;
      }
      if (!goBack()) void CapApp.minimizeApp();
    });
    return () => {
      void sub.then((s) => s.remove());
      void resume.then((s) => s.remove());
      void pause.then((s) => s.remove());
    };
  }, []);

  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}
