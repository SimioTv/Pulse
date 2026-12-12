import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useClient } from '../../state/auth';
import { pauseCarMode, useCarDevice } from '../../state/car';
import { useOfflineLibrary } from '../../state/downloads';
import { setFavoriteOverride, useFavorite } from '../../state/favorites';
import { usePlayer, usePosition, type QueueSource } from '../../state/player';
import { toast } from '../../state/toast';
import { prepareMix, suggest, takeMix } from '../../state/taste';
import type { Track } from '../../core/jellyfin/types';
import { t } from '../../i18n';
import { keepScreenOn, setWindowBrightness } from '../../platform/systemUi';
import { isNight } from '../../core/sun';
import { pushOverlay } from '../overlays';
import { useQuery } from '../../state/cache';
import { usePins, useSettings } from '../../state/settings';
import { libraryItems, LIBRARY_KEY, loadMyLibrary, sortItems, type Item } from '../libraryItems';
import { Cover } from './Cover';
import {
  IconDownload,
  IconExit,
  IconMoon,
  IconHeart,
  IconHome,
  IconLibrary,
  IconNext,
  IconPin,
  IconPause,
  IconPlay,
  IconPrev,
  IconRadio,
  IconShuffle,
} from './Icons';
import { HideButton } from './Player';

/**
 * Mode voiture : gros boutons, peu d'éléments, textes lisibles d'un coup d'œil.
 * Il reste ouvert tant que l'appareil « voiture » est connecté, et garde l'écran allumé pendant ce temps.
 * Navigation du mode normal (Lecteur, Accueil, Bibliothèque) : onglets en bas en portrait, à gauche en paysage.
 * La disposition suit la place laissée à Pulse (plein écran, paysage, moitié d'écran, petite fenêtre).
 */
type Layout = 'full' | 'landscape' | 'half' | 'small';
type Tab = 'player' | 'home' | 'library';

function layoutFor(w: number, h: number): Layout {
  if (h < 330) return 'small';
  if (w > h) return 'landscape';
  if (h < 640) return 'half';
  return 'full';
}

function useLayout(): Layout {
  const [layout, setLayout] = useState(() => layoutFor(window.innerWidth, window.innerHeight));
  useEffect(() => {
    const on = () => setLayout(layoutFor(window.innerWidth, window.innerHeight));
    window.addEventListener('resize', on);
    window.visualViewport?.addEventListener('resize', on);
    return () => {
      window.removeEventListener('resize', on);
      window.visualViewport?.removeEventListener('resize', on);
    };
  }, []);
  return layout;
}

export function CarMode() {
  const layout = useLayout();
  const [tab, setTab] = useState<Tab>('player');

  // Écran allumé tant que le mode voiture est affiché (le drapeau tombe de lui-même en arrière-plan).
  useEffect(() => {
    keepScreenOn(true);
    return () => keepScreenOn(false);
  }, []);

  const dimmed = useNightDim();

  // Retour : revient au lecteur. Depuis le lecteur, il ne fait rien : le mode ne se quitte pas en roulant.
  useEffect(() => pushOverlay(() => setTab('player')), []);

  const go = (next: Tab) => setTab(next);
  const played = () => setTab('player');

  // Moitié d'écran et petite fenêtre : dispositions 0.9.0, sans onglets.
  if (layout === 'small' || layout === 'half') {
    return (
      <div className={`car car--${layout} ${dimmed ? 'is-dimmed' : ''}`} role="dialog" aria-label={t('car.title')}>
        {dimmed && <NightVeil />}
        {tab === 'player' ? (
          <CarPlayer layout={layout} onHome={() => go('home')} />
        ) : (
          <div className="car__page">
            <CarHome onPlayed={played} compact />
            <CarMiniBar onOpen={played} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`car car--${layout} car--tabs ${dimmed ? 'is-dimmed' : ''}`}
      role="dialog"
      aria-label={t('car.title')}
    >
      {dimmed && <NightVeil />}
      {layout === 'landscape' && <CarTabs tab={tab} onTab={go} vertical />}
      <div className="car__page">
        {tab === 'player' && <CarPlayer layout={layout} onHome={() => go('home')} />}
        {tab === 'home' && <CarHome onPlayed={played} landscape={layout === 'landscape'} />}
        {tab === 'library' && <CarLibrary onPlayed={played} />}
        {tab !== 'player' && <CarMiniBar onOpen={played} />}
      </div>
      {layout !== 'landscape' && <CarTabs tab={tab} onTab={go} />}
    </div>
  );
}

/*
 * Nuit : après 10 s sans toucher l'écran, la fenêtre de Pulse passe à environ 10 % de luminosité
 * (l'écran reste allumé, tout reste lisible) avec un voile sombre. Le premier toucher rallume sans
 * déclencher de bouton. Seulement entre le coucher et le lever du soleil (fuseau horaire du téléphone).
 */
const DIM_AFTER_MS = 10_000;
const DIM_BRIGHTNESS = 0.1;

function useNightDim() {
  const [dimmed, setDimmed] = useState(false);
  const dimmedRef = useRef(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let swallowClick = 0;
    const set = (on: boolean) => {
      if (dimmedRef.current === on) return;
      dimmedRef.current = on;
      setDimmed(on);
      setWindowBrightness(on ? DIM_BRIGHTNESS : -1);
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (isNight()) set(true);
        else arm();
      }, DIM_AFTER_MS);
    };
    const onTouch = (e: Event) => {
      if (dimmedRef.current) {
        // Premier toucher : on rallume seulement, sans déclencher le bouton touché.
        e.preventDefault();
        e.stopPropagation();
        swallowClick = Date.now();
        set(false);
      }
      arm();
    };
    const onClick = (e: Event) => {
      if (swallowClick && Date.now() - swallowClick < 400) {
        swallowClick = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('pointerdown', onTouch, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onTouch, true);
    arm();
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onTouch, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onTouch, true);
      if (dimmedRef.current) setWindowBrightness(-1);
    };
  }, []);
  return dimmed;
}

function NightVeil() {
  return (
    <div className="car__veil" aria-hidden="true">
      <span className="car__veil-hint">
        <IconMoon size={18} />
        {t('car.wake')}
      </span>
    </div>
  );
}

function CarTabs({ tab, onTab, vertical }: { tab: Tab; onTab: (t: Tab) => void; vertical?: boolean }) {
  const items: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'player', label: t('car.player'), icon: <IconPlay size={30} /> },
    { id: 'home', label: t('nav.home'), icon: <IconHome size={30} /> },
    { id: 'library', label: t('nav.library'), icon: <IconLibrary size={30} /> },
  ];
  return (
    <nav className={`car__tabs ${vertical ? 'is-vertical' : ''}`} aria-label={t('car.title')}>
      {items.map((it) => (
        <button
          key={it.id}
          className={`car__tab ${tab === it.id ? 'is-current' : ''}`}
          aria-current={tab === it.id ? 'page' : undefined}
          onClick={() => onTab(it.id)}
        >
          {it.icon}
          {it.label}
        </button>
      ))}
      {vertical && <CarExit />}
    </nav>
  );
}

/**
 * Sortie du mode voiture : petite icône discrète qu'il faut maintenir 2 s (un anneau se remplit).
 * Un simple appui n'affiche qu'une bulle d'aide. Met le mode en pause jusqu'à la déconnexion, sans toucher aux réglages.
 */
const HOLD_MS = 2000;

function CarExit() {
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(hintTimer.current);
    },
    [],
  );
  const start = () => {
    clearTimeout(timer.current);
    setHolding(true);
    setHint(true);
    clearTimeout(hintTimer.current);
    timer.current = setTimeout(() => {
      setHolding(false);
      setHint(false);
      pauseCarMode();
      toast(t('car.pausedToast'));
    }, HOLD_MS);
  };
  const cancel = () => {
    clearTimeout(timer.current);
    setHolding(false);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(false), 2500);
  };
  return (
    <span className="car__exit-wrap">
      <button
        className={`car__exit ${holding ? 'is-holding' : ''}`}
        aria-label={t('car.exitHold')}
        onPointerDown={start}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start();
        }}
        onKeyUp={(e) => {
          if (e.key === 'Enter' || e.key === ' ') cancel();
        }}
      >
        <svg className="car__exit-ring" viewBox="0 0 44 44" aria-hidden="true">
          <circle cx="22" cy="22" r="20" />
        </svg>
        <IconExit size={20} />
      </button>
      {hint && (
        <span className="car__exit-hint" role="status">
          {t('car.exitHint')}
        </span>
      )}
    </span>
  );
}

function CarChip() {
  const device = useCarDevice();
  return (
    <span className="car__chip">
      {device ? `${device} · ` : ''}
      {t('car.screenOn')}
    </span>
  );
}

/* ------------------------------------------------------------ lecteur */

function CarPlayer({ layout, onHome }: { layout: Layout; onHome: () => void }) {
  const p = usePlayer();
  const client = useClient();
  const cur = p.current;
  const art = cur ? client.imageUrl(cur.imageId, cur.imageTag, 600) : undefined;
  const mix = useMix();

  const controls = (
    <div className="car__controls">
      <button className="car__btn" onClick={() => void p.previous()} aria-label={t('player.previous')}>
        <IconPrev size={36} />
      </button>
      <button
        className="car__btn car__btn--main"
        onClick={() => void p.toggle()}
        aria-label={p.isPlaying ? t('player.pause') : t('player.play')}
      >
        {p.isPlaying ? <IconPause size={44} /> : <IconPlay size={44} />}
      </button>
      <button className="car__btn" onClick={() => void p.next()} aria-label={t('player.next')}>
        <IconNext size={36} />
      </button>
    </div>
  );

  const title = (
    <div className="car__title">
      <h1>{cur?.title ?? t('car.nothing')}</h1>
      {cur && <span>{cur.artist}</span>}
    </div>
  );

  if (layout === 'small') {
    return (
      <div className="car__small">
        {title}
        <CarProgress thin />
        {controls}
      </div>
    );
  }

  if (layout === 'half') {
    return (
      <div className="car__half">
        <div className="car__row">
          <Cover src={art} className="car__thumb" />
          {title}
          {cur && <HideButton track={cur} className="car__round" size={26} />}
          {cur && <CarLike track={cur} round />}
        </div>
        <CarProgress />
        {controls}
        <div className="car__row">
          <button className="car__pill" onClick={onHome}>
            <IconLibrary size={24} />
            {t('car.browse')}
          </button>
          <CarExit />
        </div>
      </div>
    );
  }

  if (layout === 'landscape') {
    return (
      <div className="car__landscape">
        <Cover src={art} className="car__art" eager />
        <div className="car__side">
          {title}
          <CarProgress />
          {controls}
          <div className="car__actions">
            {cur && <HideButton track={cur} className="car__tile-sm" size={28} />}
            {cur && <CarLike track={cur} />}
            <button className="car__tile-sm" onClick={() => void mix()} aria-label={t('car.mix')}>
              <IconShuffle size={28} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="car__full">
      <div className="car__head">
        <span className="car__label">{t('car.title').toUpperCase()}</span>
        <CarChip />
        <CarExit />
      </div>
      <Cover src={art} className="car__art" eager />
      {title}
      <CarProgress />
      {controls}
      <div className="car__shortcuts">
        {cur ? (
          <HideButton track={cur} className="car__tile" size={26}>
            {t('car.dislike')}
          </HideButton>
        ) : (
          <span />
        )}
        {cur ? <CarLike track={cur} labelled /> : <span />}
        <button className="car__tile" onClick={() => void mix()}>
          <IconShuffle size={26} />
          {t('car.mix')}
        </button>
      </div>
    </div>
  );
}

function CarProgress({ thin }: { thin?: boolean }) {
  const { positionMs, durationMs } = usePosition();
  const pct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;
  const fmt = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  return (
    <div className={`car__progress ${thin ? 'is-thin' : ''}`}>
      <div className="car__bar">
        <div style={{ width: `${pct}%` }} />
      </div>
      {!thin && (
        <div className="car__times">
          <span>{fmt(positionMs)}</span>
          <span>{fmt(durationMs)}</span>
        </div>
      )}
    </div>
  );
}

function CarLike({ track, round, labelled }: { track: Track; round?: boolean; labelled?: boolean }) {
  const client = useClient();
  const fav = useFavorite(track.id, track.isFavorite);
  const toggle = async () => {
    setFavoriteOverride(track.id, !fav);
    try {
      await client.setFavorite(track.id, !fav);
      toast(!fav ? t('fav.added') : t('fav.removed'));
    } catch {
      setFavoriteOverride(track.id, fav);
      toast(t('fav.error'));
    }
  };
  const label = fav ? t('fav.remove') : t('fav.add');
  if (labelled) {
    return (
      <button className={`car__tile ${fav ? 'is-on' : ''}`} onClick={() => void toggle()} aria-label={label}>
        <IconHeart size={26} filled={fav} />
        {t('car.like')}
      </button>
    );
  }
  return (
    <button
      className={`${round ? 'car__round' : 'car__tile-sm'} ${fav ? 'is-on' : ''}`}
      onClick={() => void toggle()}
      aria-label={label}
    >
      <IconHeart size={28} filled={fav} />
    </button>
  );
}

/* ------------------------------------------------------------ accueil */

function useMix() {
  const client = useClient();
  const p = usePlayer();
  useEffect(() => prepareMix(client), [client]);
  return async () => {
    try {
      const tracks = await takeMix(client);
      if (tracks.length) await p.playTracks(tracks, 0, { source: { type: 'mix', name: t('home.randomMix') } });
    } catch {
      toast(t('home.mixError'));
    }
  };
}

function usePlay(onPlayed: () => void) {
  const p = usePlayer();
  return (load: () => Promise<Track[]>, source: QueueSource, shuffle = false) =>
    async () => {
      try {
        const tracks = await load();
        if (!tracks.length) return toast(t('car.empty'));
        await p.playTracks(tracks, 0, { shuffle, source });
        onPlayed();
      } catch {
        toast(t('error.action'));
      }
    };
}

function CarHome({ onPlayed, landscape, compact }: { onPlayed: () => void; landscape?: boolean; compact?: boolean }) {
  const client = useClient();
  const p = usePlayer();
  const offline = useOfflineLibrary();
  const mix = useMix();
  const play = usePlay(onPlayed);
  const [recent, setRecent] = useState<{ id: string; name: string; artist: string; imageTag?: string }[]>([]);

  useEffect(() => {
    if (landscape || compact) return;
    let live = true;
    client
      .recentlyPlayedAlbums(6)
      .then((a) => live && setRecent(a))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client, landscape, compact]);

  const tiles: { label: string; icon: ReactNode; onClick: () => void }[] = [
    { label: t('home.randomMix'), icon: <IconShuffle size={32} />, onClick: () => void mix().then(onPlayed) },
    {
      label: t('liked.title'),
      icon: <IconHeart size={32} filled />,
      onClick: play(async () => (await client.tracks({ favorites: true, sort: 'Random', limit: 300 })).items, {
        type: 'favorites',
        name: t('liked.title'),
      }),
    },
    {
      label: t('car.radio'),
      icon: <IconRadio size={32} />,
      onClick: play(
        async () => {
          const seed = p.current ?? (await client.randomTracks(1))[0];
          return seed ? suggest(client, await client.instantMix(seed.id, 80), 60) : [];
        },
        { type: 'mix', name: t('car.radio') },
      ),
    },
    {
      label: t('home.downloaded'),
      icon: <IconDownload size={32} />,
      onClick: play(
        async () => Object.values(offline.tracks),
        { type: 'tracks', name: t('home.downloadedTracks') },
        true,
      ),
    },
  ];

  return (
    <div className={`car__home ${landscape ? 'is-landscape' : ''}`}>
      <div className="car__head">
        <h1>{t('nav.home')}</h1>
        {!landscape && !compact && <CarChip />}
      </div>
      <div className="car__grid">
        {tiles.map((tile) => (
          <button key={tile.label} className="car__big" onClick={tile.onClick}>
            <span className="car__big-icon">{tile.icon}</span>
            {tile.label}
          </button>
        ))}
      </div>
      {recent.length > 0 && (
        <>
          <h2 className="car__h2">{t('home.recentlyPlayed')}</h2>
          <div className="car__cards">
            {recent.map((a) => (
              <button
                key={a.id}
                className="car__card"
                onClick={play(async () => (await client.album(a.id)).tracks, {
                  type: 'album',
                  id: a.id,
                  name: a.name,
                })}
              >
                <Cover src={client.imageUrl(a.id, a.imageTag, 300)} className="car__card-art" />
                <strong>{a.name}</strong>
                <span>{a.artist}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ bibliothèque */

/** Même contenu que « Ma bibliothèque » (likés, playlists, albums et artistes aimés), épinglés en premier. */
type Shelf = 'all' | 'playlists' | 'albums' | 'artists';
const SHELF_KINDS: Record<Shelf, Item['kind'][]> = {
  all: ['liked', 'playlist', 'album', 'artist'],
  playlists: ['liked', 'playlist'],
  albums: ['album'],
  artists: ['artist'],
};

function CarLibrary({ onPlayed }: { onPlayed: () => void }) {
  const client = useClient();
  const play = usePlay(onPlayed);
  const pins = usePins();
  const settings = useSettings();
  const [shelf, setShelf] = useState<Shelf>('all');
  const { data, error } = useQuery(LIBRARY_KEY, () => loadMyLibrary(client));

  const rows = useMemo(() => {
    if (!data) return null;
    const kinds = SHELF_KINDS[shelf];
    return sortItems(
      libraryItems(data, client).filter((it) => kinds.includes(it.kind)),
      settings.librarySort,
      pins,
    );
  }, [data, client, shelf, settings.librarySort, pins]);

  const open = (it: Item) => {
    if (it.kind === 'liked') {
      return play(async () => (await client.tracks({ favorites: true, sort: 'Random', limit: 300 })).items, {
        type: 'favorites',
        name: t('liked.title'),
      });
    }
    if (it.kind === 'playlist') {
      return play(async () => (await client.playlist(it.id)).tracks, { type: 'playlist', id: it.id, name: it.title });
    }
    if (it.kind === 'album') {
      return play(async () => (await client.album(it.id)).tracks, { type: 'album', id: it.id, name: it.title });
    }
    return play(() => client.artistTracks(it.id, true), { type: 'artist', id: it.id, name: it.title });
  };

  const shelves: { id: Shelf; label: string }[] = [
    { id: 'all', label: t('car.all') },
    { id: 'playlists', label: t('library.playlists') },
    { id: 'albums', label: t('library.albums') },
    { id: 'artists', label: t('library.artists') },
  ];

  return (
    <div className="car__library">
      <div className="car__head">
        <h1>{t('nav.library')}</h1>
      </div>
      <div className="car__seg" role="group">
        {shelves.map((sh) => (
          <button
            key={sh.id}
            className={shelf === sh.id ? 'is-current' : ''}
            aria-pressed={shelf === sh.id}
            onClick={() => setShelf(sh.id)}
          >
            {sh.label}
          </button>
        ))}
      </div>
      <div className="car__list">
        {rows === null && !error && <span className="spinner" />}
        {(rows?.length === 0 || (error && !data)) && <p className="car__note">{t('car.empty')}</p>}
        {rows?.map((it) => (
          <button key={it.key} className="car__item" onClick={open(it)}>
            {it.kind === 'liked' ? (
              <span className="car__item-art car__liked">
                <IconHeart size={30} filled />
              </span>
            ) : (
              <Cover src={it.image} className={`car__item-art ${it.round ? 'is-round' : ''}`} />
            )}
            <span className="car__item-text">
              <strong>{it.title}</strong>
              <span>
                {pins.includes(it.key) && <IconPin size={15} className="car__pin" />}
                {it.subtitle}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CarMiniBar({ onOpen }: { onOpen: () => void }) {
  const p = usePlayer();
  const client = useClient();
  const cur = p.current;
  if (!cur) return null;
  return (
    <div className="car__mini">
      <button className="car__mini-open" onClick={onOpen} aria-label={t('car.player')}>
        <Cover src={client.imageUrl(cur.imageId, cur.imageTag, 200)} className="car__mini-art" />
        <span className="car__mini-text">
          <strong>{cur.title}</strong>
          <span>{cur.artist}</span>
        </span>
      </button>
      <HideButton track={cur} className="car__round" size={24} />
      <button
        className="car__btn car__btn--main car__btn--sm"
        onClick={() => void p.toggle()}
        aria-label={p.isPlaying ? t('player.pause') : t('player.play')}
      >
        {p.isPlaying ? <IconPause size={30} /> : <IconPlay size={30} />}
      </button>
    </div>
  );
}
