import { useEffect, useRef, useState } from 'react';
import { offlineLyrics } from '../../state/offlineExtras';
import { activeLineIndex, type Lyrics } from '../../core/lyrics';
import { t } from '../../i18n';
import { useClient } from '../../state/auth';
import { usePlayer, usePosition } from '../../state/player';
import { useElastic } from '../elastic';
import { IconClose } from './Icons';

/* ------------------------------------------------------------ chargement (avec cache mémoire) */

type LyricsState =
  { status: 'loading' } | { status: 'none' } | { status: 'error' } | { status: 'ready'; lyrics: Lyrics };

const cache = new Map<string, Lyrics | null>();

export function useLyrics(trackId: string | undefined, enabled = true): LyricsState {
  const client = useClient();
  const [state, setState] = useState<LyricsState>({ status: 'loading' });

  useEffect(() => {
    if (!trackId || !enabled) return;
    if (cache.has(trackId)) {
      const hit = cache.get(trackId) ?? null;
      setState(hit ? { status: 'ready', lyrics: hit } : { status: 'none' });
      return;
    }
    let alive = true;
    setState({ status: 'loading' });
    const host = new URL(client.session.serverUrl).origin;
    const fromOffline = () =>
      offlineLyrics(host, trackId).then((l) => {
        if (!alive) return;
        if (l === undefined) setState({ status: 'error' });
        else setState(l ? { status: 'ready', lyrics: l } : { status: 'none' });
      });
    if (!navigator.onLine) {
      void fromOffline();
      return () => {
        alive = false;
      };
    }
    client
      .lyrics(trackId)
      .then((l) => {
        cache.set(trackId, l);
        if (alive) setState(l ? { status: 'ready', lyrics: l } : { status: 'none' });
      })
      // Hors ligne ou serveur injoignable : les paroles gardées avec les téléchargements.
      .catch(() => void fromOffline());
    return () => {
      alive = false;
    };
  }, [client, trackId, enabled]);

  return state;
}

/* ------------------------------------------------------------ position lissée */

/**
 * Le lecteur natif donne la position deux fois par seconde : entre deux mises à jour,
 * on l'extrapole image par image pour que la ligne change pile au bon moment.
 * Ne déclenche un rendu que lorsque la ligne active change.
 */
function useActiveLine(lyrics: Lyrics | null, playing: boolean) {
  const pos = usePosition();
  const base = useRef({ ms: pos.positionMs, at: performance.now() });
  base.current = { ms: pos.positionMs, at: performance.now() };
  const [active, setActive] = useState(-1);

  useEffect(() => {
    if (!lyrics?.synced) return;
    let frame = 0;
    const tick = () => {
      const now = playing ? base.current.ms + (performance.now() - base.current.at) : base.current.ms;
      const idx = activeLineIndex(lyrics.lines, now);
      setActive((prev) => (prev === idx ? prev : idx));
      if (playing) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [lyrics, playing, pos.positionMs]);

  return active;
}

/* ------------------------------------------------------------ vue plein écran */

export function LyricsSheet({ closing, onClose }: { closing?: boolean; onClose: () => void }) {
  const player = usePlayer();
  const cur = player.current;
  const state = useLyrics(cur?.id);
  const lyrics = state.status === 'ready' ? state.lyrics : null;
  const active = useActiveLine(lyrics, player.isPlaying);

  const listRef = useRef<HTMLDivElement>(null);
  useElastic(listRef);
  const userScrollUntil = useRef(0);

  // Suit la ligne en cours, sauf si l'utilisateur vient de faire défiler lui-même.
  useEffect(() => {
    const list = listRef.current;
    if (!list || active < 0 || performance.now() < userScrollUntil.current) return;
    const line = list.querySelector<HTMLElement>(`[data-line="${active}"]`);
    if (!line) return;
    const reduced = document.documentElement.dataset.motion === 'reduced';
    list.scrollTo({ top: line.offsetTop - list.clientHeight * 0.32, behavior: reduced ? 'auto' : 'smooth' });
  }, [active]);

  const markUserScroll = () => {
    userScrollUntil.current = performance.now() + 4000;
  };

  return (
    <div className={`queue lyrics ${closing ? 'is-closing' : ''}`} role="dialog" aria-label={t('lyrics.title')}>
      <div className="queue__head">
        <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
          <IconClose />
        </button>
        <div className="lyrics__head">
          <strong>{cur?.title}</strong>
          <small>{cur?.artist}</small>
        </div>
        <span />
      </div>
      <div className="elastic-clip elastic-clip--fill">
        <div
          className={`lyrics__list ${lyrics && !lyrics.synced ? 'lyrics--plain' : ''}`}
          ref={listRef}
          onTouchStart={markUserScroll}
          onWheel={markUserScroll}
        >
          {state.status === 'loading' && <span className="spinner lyrics__spinner" />}
          {(state.status === 'none' || state.status === 'error') && (
            <div className="lyrics__empty">
              <strong>{state.status === 'none' ? t('lyrics.none') : t('lyrics.error')}</strong>
              {state.status === 'none' && <p>{t('lyrics.noneHint')}</p>}
            </div>
          )}
          {lyrics?.lines.map((line, i) =>
            lyrics.synced ? (
              <button
                key={i}
                data-line={i}
                className={`lyrics__line ${i === active ? 'is-active' : i < active ? 'is-past' : ''}`}
                onClick={() => {
                  userScrollUntil.current = 0;
                  void player.seek(line.startMs ?? 0);
                  if (!player.isPlaying) void player.toggle();
                }}
              >
                {line.text || '♪'}
              </button>
            ) : (
              <p key={i} className="lyrics__line">
                {line.text || ' '}
              </p>
            ),
          )}
          {lyrics && !lyrics.synced && <p className="lyrics__note">{t('lyrics.unsynced')}</p>}
        </div>
      </div>
    </div>
  );
}
