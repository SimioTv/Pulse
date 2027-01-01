import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useElastic } from '../elastic';
import { pushOverlay } from '../overlays';
import { DevicesButton } from './Remote';
import { navigate } from '../router';
import { useClient } from '../../state/auth';
import { usePlayer, usePosition, useSleep, type QueueSource } from '../../state/player';
import { setDisliked, setHidden, useDisliked, useHiddenIn, type Context } from '../../state/likes';
import type { Track } from '../../core/jellyfin/types';
import { getSettings, updateSettings, useSettings } from '../../state/settings';
import { openSleepTimer } from './Actions';
import { formatTime } from '../../core/format';
import { useDominantColor } from '../hooks/useDominantColor';
import { vibrate } from '../haptics';
import { Cover } from './Cover';
import {
  IconClose,
  IconChevronDown,
  IconMoon,
  IconMore,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconLyrics,
  IconQueue,
  IconRepeat,
  IconShuffle,
} from './Icons';
import { FavoriteButton, openTrackMenu } from './TrackMenu';
import { TrackRow } from './TrackRow';
import { QueueList } from './QueueList';
import { t } from '../../i18n';
import { LyricsSheet, useLyrics } from './Lyrics';

/* ------------------------------------------------------------ barre de progression */

export function SeekBar() {
  const { seek } = usePlayer();
  const { positionMs, durationMs, bufferedMs } = usePosition();
  const settings = useSettings();
  const [drag, setDragState] = useState<number | null>(null);
  // Référence en plus de l'état : la fin du geste lit toujours la dernière valeur.
  const dragRef = useRef<number | null>(null);
  const setDrag = (v: number | null) => {
    dragRef.current = v;
    setDragState(v);
  };
  const commit = () => {
    const v = dragRef.current;
    if (v !== null) void seek(v);
    setDrag(null);
  };
  const shown = drag ?? positionMs;
  const max = Math.max(durationMs, 1);
  const pct = Math.min(100, (shown / max) * 100);
  const buf = Math.min(100, (bufferedMs / max) * 100);
  return (
    <div className="seek">
      <div className="seek__track" style={{ ['--pct' as string]: `${pct}%`, ['--buf' as string]: `${buf}%` }}>
        <input
          type="range"
          min={0}
          max={max}
          step={500}
          value={Math.min(shown, max)}
          aria-label={t('player.position')}
          onChange={(e) => setDrag(Number(e.target.value))}
          onPointerUp={commit}
          onTouchEnd={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
      </div>
      <div className="seek__times">
        <span>{formatTime(shown)}</span>
        <button
          className="seek__total"
          onClick={() => updateSettings({ timeDisplay: settings.timeDisplay === 'total' ? 'remaining' : 'total' })}
          aria-label={t('player.toggleTime')}
        >
          {settings.timeDisplay === 'remaining'
            ? `-${formatTime(Math.max(0, durationMs - shown))}`
            : formatTime(durationMs)}
        </button>
      </div>
    </div>
  );
}

function MiniProgress() {
  const { positionMs, durationMs } = usePosition();
  const pct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;
  return (
    <div className="mini__progress">
      <div style={{ transform: `scaleX(${pct / 100})` }} />
    </div>
  );
}

/* ------------------------------------------------------------ mini-lecteur */

export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const client = useClient();
  const { current, isPlaying, buffering, toggle, next, previous } = usePlayer();
  const art = current ? client.imageUrl(current.imageId, current.imageTag, 160) : undefined;
  const color = useDominantColor(getSettings().dynamicColors ? art : undefined, 'var(--surface-2)');
  const touch = useRef<{ x: number; y: number } | null>(null);
  if (!current) return null;
  return (
    <div
      className="mini"
      style={{ ['--mini-bg' as string]: color }}
      onClick={onOpen}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x;
        const dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 70 && Math.abs(dy) < 40) {
          e.preventDefault();
          vibrate();
          void (dx < 0 ? next() : previous());
        } else if (dy < -40 && Math.abs(dx) < 40) {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <Cover src={art} className="cover--mini" eager />
      <div className="mini__text">
        <span className="mini__title">{current.title}</span>
        <span className="mini__artist">{current.artist}</span>
      </div>
      <FavoriteButton id={current.id} initial={current.isFavorite} size={22} />
      <button
        className="icon-btn mini__play"
        aria-label={isPlaying ? t('player.pause') : t('player.play')}
        onClick={(e) => {
          e.stopPropagation();
          void toggle();
        }}
      >
        {isPlaying ? <IconPause size={26} /> : <IconPlay size={26} />}
        {buffering && <span className="spinner spinner--ring" />}
      </button>
      <MiniProgress />
    </div>
  );
}

/* ------------------------------------------------------------ lecteur plein écran */

export function FullPlayer({ open, onClose, wide }: { open: boolean; onClose: () => void; wide?: boolean }) {
  const client = useClient();
  const p = usePlayer();
  const [showQueue, setShowQueue] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [dragY, setDragY] = useState(0);
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const cur = p.current;
  const art = cur ? client.imageUrl(cur.imageId, cur.imageTag, 900) : undefined;
  const color = useDominantColor(
    cur && getSettings().dynamicColors ? client.imageUrl(cur.imageId, cur.imageTag, 160) : undefined,
  );

  useEffect(() => {
    if (!open) return;
    return pushOverlay(onClose);
  }, [open, onClose]);

  useEffect(() => {
    if (!showQueue) return;
    return pushOverlay(() => setShowQueue(false));
  }, [showQueue]);

  useEffect(() => {
    if (!showLyrics) return;
    return pushOverlay(() => setShowLyrics(false));
  }, [showLyrics]);

  // File et paroles restent affichées le temps de leur animation de fermeture.
  const queue = useExit(showQueue);
  const lyrics = useExit(showLyrics);

  // Paroles préchargées dès que le lecteur est ouvert : le bouton indique s'il y en a.
  const lyricsState = useLyrics(cur?.id, open);

  useEffect(() => {
    if (open && !cur) onClose();
  }, [open, cur, onClose]);

  if (!cur) return null;

  const sourceLabel = p.source
    ? {
        album: t('common.album'),
        artist: t('common.artist'),
        playlist: t('common.playlist'),
        search: t('source.search'),
        mix: t('source.mix'),
        favorites: t('source.favorites'),
        tracks: t('source.tracks'),
      }[p.source.type]
    : t('player.playing');

  return (
    <div
      className={`full ${open ? 'is-open' : ''}`}
      style={{
        ['--full-bg' as string]: color,
        transform: open ? `translateY(${dragY}px)` : undefined,
        transition: dragY ? 'none' : undefined,
      }}
      aria-hidden={!open}
    >
      <div
        className="full__inner"
        // File d'attente ouverte : le lecteur derrière n'est plus ni touchable ni lu par TalkBack.
        inert={showQueue || showLyrics}
        onTouchStart={(e) => {
          if (showQueue || (e.target as HTMLElement).closest('input')) return;
          start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const dy = e.touches[0].clientY - s.y;
          const dx = e.touches[0].clientX - s.x;
          if (dy > 0 && Math.abs(dy) > Math.abs(dx)) setDragY(dy);
        }}
        onTouchEnd={() => {
          const s = start.current;
          start.current = null;
          if (!s) return;
          const fast = Date.now() - s.t < 250 && dragY > 60;
          if (dragY > 160 || fast) onClose();
          setDragY(0);
        }}
        onTouchCancel={() => {
          start.current = null;
          setDragY(0);
        }}
      >
        <header className="full__head">
          <button className="icon-btn" onClick={onClose} aria-label={t('player.minimize')}>
            <IconChevronDown size={30} />
          </button>
          <div className="full__source">
            <small>{sourceLabel.toUpperCase()}</small>
            <strong>{p.source?.name ?? cur.album}</strong>
          </div>
          <button
            className="icon-btn"
            onClick={() => openTrackMenu(cur, undefined, contextOf(p.source))}
            aria-label={t('common.moreOptions')}
          >
            <IconMore />
          </button>
        </header>

        <ArtSwipe art={art} onNext={() => void p.next()} onPrev={() => void p.previous()} />

        <div className="full__meta">
          <div className="full__titles">
            <h1 className="marquee">{cur.title}</h1>
            <button
              className="full__artist"
              onClick={() => {
                if (cur.artistId) {
                  onClose();
                  navigate(`/artist/${cur.artistId}`);
                }
              }}
            >
              {cur.artist}
            </button>
          </div>
          <HideButton track={cur} />
          <FavoriteButton id={cur.id} initial={cur.isFavorite} size={28} />
        </div>

        <SeekBar />

        <div className="full__controls">
          <button
            className={`icon-btn ${p.shuffle ? 'is-active dot' : ''}`}
            onClick={() => void p.toggleShuffle()}
            aria-label={t('player.shuffle')}
          >
            <IconShuffle size={26} />
          </button>
          <button className="icon-btn" onClick={() => void p.previous()} aria-label={t('player.previous')}>
            <IconPrev size={36} />
          </button>
          <button
            className="play-btn play-btn--xl"
            onClick={() => {
              vibrate();
              void p.toggle();
            }}
            aria-label={p.isPlaying ? t('player.pause') : t('player.play')}
          >
            {p.isPlaying ? <IconPause size={34} /> : <IconPlay size={34} />}
            {p.buffering && <span className="spinner spinner--ring" />}
          </button>
          <button className="icon-btn" onClick={() => void p.next()} aria-label={t('player.next')}>
            <IconNext size={36} />
          </button>
          <button
            className={`icon-btn ${p.repeat !== 'off' ? 'is-active dot' : ''}`}
            onClick={() => void p.cycleRepeat()}
            aria-label={t('player.repeat')}
          >
            <IconRepeat size={26} one={p.repeat === 'one'} />
          </button>
        </div>

        <div className="full__footer">
          <SleepButton />
          {/* L'album n'est rappelé ici que s'il n'est pas déjà affiché en haut (lecture d'une playlist, d'un mix…). */}
          <span className="full__quality">{(p.source?.name ?? cur.album) === cur.album ? '' : cur.album}</span>
          <div className="full__footer-end">
            <button
              className={`icon-btn lyrics-btn ${lyricsState.status === 'ready' ? 'has-lyrics' : ''} ${
                lyricsState.status === 'none' ? 'is-dim' : ''
              }`}
              onClick={() => setShowLyrics(true)}
              aria-label={t('lyrics.title')}
            >
              <IconLyrics />
            </button>
            <button className="icon-btn" onClick={() => setShowQueue(true)} aria-label={t('player.queue')}>
              <IconQueue />
            </button>
            <DevicesButton />
          </div>
        </div>
      </div>

      {queue.mounted && <QueueSheet closing={queue.closing} onClose={() => setShowQueue(false)} />}
      {/* Windows, fenêtre large : paroles toujours affichées à droite de la pochette. */}
      {wide && open && (
        <div className="full__lyrics-pane">
          <LyricsSheet onClose={onClose} />
        </div>
      )}
      {!wide && lyrics.mounted && <LyricsSheet closing={lyrics.closing} onClose={() => setShowLyrics(false)} />}
    </div>
  );
}

export function SleepButton() {
  const sleep = useSleep();
  const active = sleep.remainingMs > 0 || sleep.endOfTrack;
  return (
    <button
      className={`icon-btn sleep-btn ${active ? 'is-active' : ''}`}
      onClick={openSleepTimer}
      aria-label={t('sleep.title')}
    >
      <IconMoon size={22} />
      {active && <small>{sleep.endOfTrack ? t('sleep.endShort') : formatTime(sleep.remainingMs)}</small>}
    </button>
  );
}

function ArtSwipe({ art, onNext, onPrev }: { art?: string; onNext: () => void; onPrev: () => void }) {
  const [dx, setDx] = useState(0);
  const s = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className="full__art"
      onTouchStart={(e) => {
        s.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchMove={(e) => {
        if (!s.current) return;
        const x = e.touches[0].clientX - s.current.x;
        const y = e.touches[0].clientY - s.current.y;
        if (Math.abs(x) > Math.abs(y)) {
          e.stopPropagation();
          setDx(x);
        }
      }}
      onTouchEnd={(e) => {
        if (Math.abs(dx) > 90) {
          e.stopPropagation();
          vibrate();
          if (dx < 0) onNext();
          else onPrev();
        }
        s.current = null;
        setDx(0);
      }}
      // Geste repris par le système (barre de notifications, geste de retour…) : sans ça la pochette
      // restait décalée et penchée jusqu'au redémarrage.
      onTouchCancel={() => {
        s.current = null;
        setDx(0);
      }}
      style={{ transform: `translateX(${dx}px) rotate(${dx / 40}deg)`, transition: dx ? 'none' : undefined }}
    >
      <Cover src={art} className="cover--full" eager />
    </div>
  );
}

/* ------------------------------------------------------------ file d'attente */

export function QueueSheet({ closing, onClose }: { closing: boolean; onClose: () => void }) {
  const p = usePlayer();
  const listRef = useRef<HTMLDivElement>(null);
  useElastic(listRef);
  const cur = p.current;
  const upcoming = p.queue.slice(p.index + 1);
  const played = p.queue.slice(0, Math.max(0, p.index));
  const nowRef = useRef<HTMLHeadingElement>(null);

  // À l'ouverture : le titre en cours en haut, le dernier titre écouté visible juste au-dessus
  // (on remonte d'un geste dans les titres déjà écoutés).
  useLayoutEffect(() => {
    const list = listRef.current;
    const now = nowRef.current;
    if (!list || !now || played.length === 0) return;
    const rows = list.querySelectorAll<HTMLElement>('.queue__played');
    const peek = rows.length ? rows[rows.length - 1].offsetHeight : 64;
    const top = now.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    list.scrollTop = Math.max(0, top - peek - 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`queue ${closing ? 'is-closing' : ''}`} role="dialog" aria-label={t('player.queue')}>
      <header className="queue__head">
        <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
          <IconChevronDown size={30} />
        </button>
        <strong>{t('player.queue')}</strong>
        <span />
      </header>
      <div className="elastic-clip elastic-clip--fill">
        <div className="queue__list" ref={listRef}>
          {played.length > 0 && (
            <>
              <h3 className="queue__label queue__label--muted">
                {t('player.history')} · {played.length}
              </h3>
              {played.map((tr, i) => (
                <div key={`${tr.id}-${i}`} className="queue__played">
                  <TrackRow track={tr} onPlay={() => void p.skipTo(i, { keepState: true })} />
                </div>
              ))}
            </>
          )}
          {cur && (
            <>
              <h3 className="queue__label" ref={nowRef}>
                {t('player.nowPlaying')}
              </h3>
              <TrackRow track={cur} onPlay={() => void p.toggle()} />
            </>
          )}
          {upcoming.length > 0 && (
            <h3 className="queue__label">
              {t('player.upNext')}
              {p.source ? ` · ${p.source.name}` : ''}
            </h3>
          )}
          {upcoming.length > 0 && (
            <>
              <p className="queue__hint">{t('player.queueHint')}</p>
              <QueueList
                tracks={upcoming}
                firstIndex={p.index + 1}
                listRef={listRef}
                onPlay={(qi) => void p.skipTo(qi, { keepState: true })}
                onMove={(from, to) => void p.move(from, to)}
                onRemove={(qi) => void p.removeAt(qi)}
              />
            </>
          )}
          {upcoming.length === 0 && <p className="empty">{t('player.queueEmpty')}</p>}
        </div>
      </div>
    </div>
  );
}

/** Durée de fermeture commune aux panneaux du lecteur (comme le lecteur plein écran). */
const EXIT_MS = 280;

/** Garde un panneau monté pendant son animation de fermeture. */
function useExit(open: boolean) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const reduced = document.documentElement.dataset.motion === 'reduced';
    const id = setTimeout(() => setMounted(false), reduced ? 0 : EXIT_MS);
    return () => clearTimeout(id);
  }, [open]);
  return { mounted: mounted || open, closing: mounted && !open };
}

/** Album ou playlist en cours de lecture (pour « Masquer ici »). */
export function contextOf(src: QueueSource | null): Context | undefined {
  return src && (src.type === 'album' || src.type === 'playlist') && src.id
    ? { type: src.type, id: src.id }
    : undefined;
}

/**
 * ✕ à côté du cœur (comme chez Spotify) : dans un album ou une playlist, « Masquer ici » ;
 * dans un mix, une radio ou la lecture continue, « Je n'aime pas ». Dans les deux cas, on passe au suivant.
 */
export function HideButton({
  track,
  className = 'icon-btn',
  size = 28,
  children,
}: {
  track: Track;
  className?: string;
  size?: number;
  children?: ReactNode;
}) {
  const p = usePlayer();
  const client = useClient();
  const ctx = contextOf(p.source);
  const hidden = useHiddenIn(ctx);
  const disliked = useDisliked(track);
  const on = ctx ? hidden.has(track.id) : disliked;
  const label = ctx
    ? on
      ? t(ctx.type === 'album' ? 'hide.showAlbum' : 'hide.showPlaylist')
      : t(ctx.type === 'album' ? 'hide.album' : 'hide.playlist')
    : on
      ? t('dislike.remove')
      : t('dislike.add');
  return (
    <button
      className={`${className} ${on ? 'is-active' : ''}`}
      aria-label={label}
      onClick={() => {
        if (ctx) setHidden(ctx, track.id, !on);
        else void setDisliked(client, track, !on);
        if (!on) void p.next();
      }}
    >
      <IconClose size={size} />
      {children}
    </button>
  );
}
