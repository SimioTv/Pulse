import { useEffect, useState, type ReactNode } from 'react';
import { useClient } from '../../state/auth';
import { dismissCarMode } from '../../state/car';
import { useOfflineLibrary } from '../../state/downloads';
import { setFavoriteOverride, useFavorite } from '../../state/favorites';
import { usePlayer, usePosition, type QueueSource } from '../../state/player';
import { toast } from '../../state/toast';
import { suggest } from '../../state/taste';
import type { Track } from '../../core/jellyfin/types';
import { t } from '../../i18n';
import { pushOverlay } from '../overlays';
import { Cover } from './Cover';
import {
  IconBack,
  IconClose,
  IconDownload,
  IconHeart,
  IconLibrary,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconRadio,
  IconShuffle,
} from './Icons';

/**
 * Mode voiture : gros boutons, peu d'éléments, textes lisibles d'un coup d'œil.
 * La disposition suit la place laissée à Pulse (plein écran, paysage, moitié d'écran, petite fenêtre).
 */
type Layout = 'full' | 'landscape' | 'half' | 'small';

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
  const [view, setView] = useState<'player' | 'browse' | 'playlists'>('player');

  // Retour : Parcourir → lecteur ; depuis le lecteur, quitte le mode voiture.
  useEffect(() => pushOverlay(dismissCarMode), []);
  useEffect(() => {
    if (view === 'player') return;
    return pushOverlay(() => setView(view === 'playlists' ? 'browse' : 'player'));
  }, [view]);

  return (
    <div className={`car car--${layout}`} role="dialog" aria-label={t('car.title')}>
      {view === 'player' && <CarPlayer layout={layout} onBrowse={() => setView('browse')} />}
      {view === 'browse' && (
        <CarBrowse
          onBack={() => setView('player')}
          onPlaylists={() => setView('playlists')}
          onPlayed={() => setView('player')}
        />
      )}
      {view === 'playlists' && <CarPlaylists onBack={() => setView('browse')} onPlayed={() => setView('player')} />}
    </div>
  );
}

/* ------------------------------------------------------------ lecteur */

function CarPlayer({ layout, onBrowse }: { layout: Layout; onBrowse: () => void }) {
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

  const close = (
    <button className="car__round" onClick={dismissCarMode} aria-label={t('car.exit')}>
      <IconClose size={26} />
    </button>
  );

  if (layout === 'half') {
    return (
      <div className="car__half">
        <div className="car__row">
          <Cover src={art} className="car__thumb" />
          {title}
          {cur && <CarLike track={cur} round />}
        </div>
        <CarProgress />
        {controls}
        <button className="car__pill" onClick={onBrowse}>
          <IconLibrary size={24} />
          {t('car.browse')}
        </button>
      </div>
    );
  }

  if (layout === 'landscape') {
    return (
      <div className="car__landscape">
        <Cover src={art} className="car__art" eager />
        <div className="car__side">
          <div className="car__row car__row--top">
            {title}
            {close}
          </div>
          <CarProgress />
          <div className="car__row">
            {controls}
            <div className="car__spacer" />
            {cur && <CarLike track={cur} />}
            <button className="car__tile-sm" onClick={onBrowse} aria-label={t('car.browse')}>
              <IconLibrary size={28} />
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
        {close}
      </div>
      <Cover src={art} className="car__art" eager />
      {title}
      <CarProgress />
      {controls}
      <div className="car__shortcuts">
        {cur ? <CarLike track={cur} labelled /> : <span />}
        <button className="car__tile" onClick={mix}>
          <IconShuffle size={26} />
          {t('car.mix')}
        </button>
        <button className="car__tile" onClick={onBrowse}>
          <IconLibrary size={26} />
          {t('car.browse')}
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

/* ------------------------------------------------------------ parcourir */

function useMix() {
  const client = useClient();
  const p = usePlayer();
  return async () => {
    try {
      const tracks = await suggest(client, await client.randomTracks(250), 100);
      if (tracks.length) await p.playTracks(tracks, 0, { source: { type: 'mix', name: t('home.randomMix') } });
    } catch {
      toast(t('home.mixError'));
    }
  };
}

function CarBrowse({
  onBack,
  onPlaylists,
  onPlayed,
}: {
  onBack: () => void;
  onPlaylists: () => void;
  onPlayed: () => void;
}) {
  const client = useClient();
  const p = usePlayer();
  const offline = useOfflineLibrary();
  const mix = useMix();

  const play =
    (load: () => Promise<Track[]>, source: QueueSource, shuffle = true) =>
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

  const tiles: { label: string; icon: ReactNode; onClick: () => void }[] = [
    {
      label: t('car.resume'),
      icon: <IconPlay size={34} />,
      onClick: () => {
        if (p.current) {
          if (!p.isPlaying) void p.toggle();
          onPlayed();
        } else {
          void mix().then(onPlayed);
        }
      },
    },
    {
      label: t('liked.title'),
      icon: <IconHeart size={34} filled />,
      onClick: play(
        async () => (await client.tracks({ favorites: true, sort: 'Random', limit: 300 })).items,
        { type: 'favorites', name: t('liked.title') },
        false,
      ),
    },
    { label: t('home.randomMix'), icon: <IconShuffle size={34} />, onClick: () => void mix().then(onPlayed) },
    {
      label: t('car.radio'),
      icon: <IconRadio size={34} />,
      onClick: play(
        async () => {
          const seed = p.current ?? (await client.randomTracks(1))[0];
          return seed ? suggest(client, await client.instantMix(seed.id, 80), 60) : [];
        },
        { type: 'mix', name: t('car.radio') },
        false,
      ),
    },
    { label: t('library.playlists'), icon: <IconLibrary size={34} />, onClick: onPlaylists },
    {
      label: t('home.downloaded'),
      icon: <IconDownload size={34} />,
      onClick: play(async () => Object.values(offline.tracks), { type: 'tracks', name: t('home.downloadedTracks') }),
    },
  ];

  return (
    <div className="car__browse">
      <div className="car__head">
        <button className="car__round" onClick={onBack} aria-label={t('common.back')}>
          <IconBack size={26} />
        </button>
        <h1>{t('car.browse')}</h1>
      </div>
      <div className="car__grid">
        {tiles.map((tile) => (
          <button key={tile.label} className="car__big" onClick={tile.onClick}>
            <span className="car__big-icon">{tile.icon}</span>
            {tile.label}
          </button>
        ))}
      </div>
      <CarMiniBar />
    </div>
  );
}

function CarPlaylists({ onBack, onPlayed }: { onBack: () => void; onPlayed: () => void }) {
  const client = useClient();
  const p = usePlayer();
  const [lists, setLists] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => {
    let live = true;
    client
      .playlists()
      .then((l) => live && setLists(l.map((x) => ({ id: x.id, name: x.name }))))
      .catch(() => live && setLists([]));
    return () => {
      live = false;
    };
  }, [client]);
  const open = async (id: string, name: string) => {
    try {
      const { tracks } = await client.playlist(id);
      if (!tracks.length) return toast(t('playlist.empty'));
      await p.playTracks(tracks, 0, { source: { type: 'playlist', id, name } });
      onPlayed();
    } catch {
      toast(t('error.action'));
    }
  };
  return (
    <div className="car__browse">
      <div className="car__head">
        <button className="car__round" onClick={onBack} aria-label={t('common.back')}>
          <IconBack size={26} />
        </button>
        <h1>{t('library.playlists')}</h1>
      </div>
      <div className="car__list">
        {lists === null && <span className="spinner" />}
        {lists?.length === 0 && <p className="car__note">{t('playlist.none')}</p>}
        {lists?.map((l) => (
          <button key={l.id} className="car__item" onClick={() => void open(l.id, l.name)}>
            {l.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function CarMiniBar() {
  const p = usePlayer();
  const client = useClient();
  const cur = p.current;
  if (!cur) return null;
  return (
    <div className="car__mini">
      <Cover src={client.imageUrl(cur.imageId, cur.imageTag, 200)} className="car__mini-art" />
      <div className="car__mini-text">
        <strong>{cur.title}</strong>
        <span>{cur.artist}</span>
      </div>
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
