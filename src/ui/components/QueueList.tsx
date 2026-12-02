import {
  useRef,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import type { Track } from '../../core/jellyfin/types';
import { vibrate } from '../haptics';
import { IconDragHandle } from './Icons';
import { TrackRow } from './TrackRow';
import { t } from '../../i18n';

/** Distance du bord de la liste où le défilement automatique démarre pendant un déplacement. */
const EDGE = 72;
/** Part de la largeur à dépasser pour retirer un titre en le glissant vers la gauche. */
const SWIPE_REMOVE = 0.35;

interface Drag {
  from: number;
  to: number;
  pointerId: number;
  startY: number;
  y: number;
  startScroll: number;
  height: number;
  frame: number;
}

/**
 * Titres « À suivre » de la file d'attente, réorganisables comme dans Deezer :
 *  - maintenir la poignée ≡ et glisser pour déplacer (la liste défile seule près des bords) ;
 *  - glisser un titre vers la gauche pour le retirer ;
 *  - au clavier, sur la poignée : flèches haut / bas pour déplacer, Suppr pour retirer.
 * Les positions sont mises à jour directement dans le DOM pendant le geste (pas de rendu React à chaque image).
 */
export function QueueList({
  tracks,
  firstIndex,
  listRef,
  onPlay,
  onMove,
  onRemove,
}: {
  tracks: Track[];
  /** Index du premier titre de la liste dans la file complète. */
  firstIndex: number;
  listRef: RefObject<HTMLDivElement | null>;
  onPlay: (queueIndex: number) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (queueIndex: number) => void;
}) {
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const drag = useRef<Drag | null>(null);
  const swipe = useRef<{ i: number; x: number; y: number; dx: number; horizontal?: boolean } | null>(null);
  const swiped = useRef(false);

  const layout = () => {
    const d = drag.current;
    if (!d) return;
    const list = listRef.current;
    const dy = d.y - d.startY + (list ? list.scrollTop - d.startScroll : 0);
    const to = Math.max(0, Math.min(tracks.length - 1, d.from + Math.round(dy / d.height)));
    if (to !== d.to) vibrate(5);
    d.to = to;
    rows.current.forEach((el, i) => {
      if (!el) return;
      if (i === d.from) {
        el.style.transform = `translate3d(0, ${dy}px, 0)`;
        return;
      }
      let shift = 0;
      if (d.from < to && i > d.from && i <= to) shift = -d.height;
      else if (d.from > to && i >= to && i < d.from) shift = d.height;
      el.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
    });
  };

  const tick = () => {
    const d = drag.current;
    const list = listRef.current;
    if (!d) return;
    if (list) {
      const r = list.getBoundingClientRect();
      if (d.y < r.top + EDGE) list.scrollTop -= Math.ceil(((r.top + EDGE - d.y) / EDGE) * 14);
      else if (d.y > r.bottom - EDGE) list.scrollTop += Math.ceil(((d.y - (r.bottom - EDGE)) / EDGE) * 14);
    }
    layout();
    d.frame = requestAnimationFrame(tick);
  };

  const endDrag = (commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);
    listRef.current?.classList.remove('is-reordering');
    rows.current.forEach((el) => {
      if (!el) return;
      el.classList.remove('is-dragging');
      el.style.transition = 'none';
      el.style.transform = '';
      // Réactive les transitions à l'image suivante, une fois le nouvel ordre affiché.
      requestAnimationFrame(() => (el.style.transition = ''));
    });
    if (commit && d.to !== d.from) onMove(firstIndex + d.from, firstIndex + d.to);
  };

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, i: number) => {
    const el = rows.current[i];
    const list = listRef.current;
    if (!el || drag.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      from: i,
      to: i,
      pointerId: e.pointerId,
      startY: e.clientY,
      y: e.clientY,
      startScroll: list?.scrollTop ?? 0,
      height: el.getBoundingClientRect().height,
      frame: 0,
    };
    el.classList.add('is-dragging');
    list?.classList.add('is-reordering');
    vibrate(14);
    drag.current.frame = requestAnimationFrame(tick);
  };

  /* -------- glisser vers la gauche pour retirer -------- */

  const swipeStart = (e: ReactTouchEvent, i: number) => {
    if (drag.current || (e.target as Element).closest('[data-no-elastic]')) return;
    swipe.current = { i, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0 };
    swiped.current = false;
  };

  const swipeMove = (e: ReactTouchEvent) => {
    const s = swipe.current;
    if (!s) return;
    const dx = e.touches[0].clientX - s.x;
    const dy = e.touches[0].clientY - s.y;
    if (s.horizontal === undefined) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      s.horizontal = Math.abs(dx) > Math.abs(dy) && dx < 0;
    }
    if (!s.horizontal) return;
    s.dx = Math.min(0, dx);
    swiped.current = true;
    const el = rows.current[s.i];
    if (el) {
      el.classList.add('is-swiping');
      el.style.setProperty('--swipe', `${s.dx}px`);
      el.classList.toggle('is-armed', -s.dx > el.offsetWidth * SWIPE_REMOVE);
    }
  };

  const swipeEnd = () => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || !s.horizontal) return;
    const el = rows.current[s.i];
    if (!el) return;
    el.classList.remove('is-swiping');
    if (-s.dx > el.offsetWidth * SWIPE_REMOVE) {
      vibrate();
      el.style.setProperty('--swipe', `${-el.offsetWidth}px`);
      el.classList.add('is-leaving');
      setTimeout(() => {
        // Retour instantané à la place d'origine : la rangée affiche ensuite le titre suivant.
        el.classList.add('is-swiping');
        el.classList.remove('is-leaving', 'is-armed');
        el.style.removeProperty('--swipe');
        requestAnimationFrame(() => el.classList.remove('is-swiping'));
        onRemove(firstIndex + s.i);
      }, 200);
    } else {
      el.classList.remove('is-armed');
      el.style.removeProperty('--swipe');
    }
  };

  return (
    <>
      {tracks.map((tr, i) => (
        <div
          key={`${tr.id}-${firstIndex + i}`}
          ref={(el) => {
            rows.current[i] = el;
          }}
          className="queue__row"
          onTouchStart={(e) => swipeStart(e, i)}
          onTouchMove={swipeMove}
          onTouchEnd={swipeEnd}
          onTouchCancel={swipeEnd}
          onClickCapture={(e) => {
            // Un glissement n'est pas un toucher : on ne lance pas le titre.
            if (swiped.current) {
              e.stopPropagation();
              swiped.current = false;
            }
          }}
        >
          <span className="queue__remove" aria-hidden="true">
            {t('player.remove')}
          </span>
          <div className="queue__slide">
            <TrackRow track={tr} onPlay={() => onPlay(firstIndex + i)} />
            <button
              className="icon-btn queue__handle"
              data-no-elastic
              aria-label={t('player.reorder', { title: tr.title })}
              onPointerDown={(e) => startDrag(e, i)}
              onPointerMove={(e) => {
                const d = drag.current;
                if (d && d.pointerId === e.pointerId) d.y = e.clientY;
              }}
              onPointerUp={() => endDrag(true)}
              onPointerCancel={() => endDrag(false)}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                const qi = firstIndex + i;
                if (e.key === 'ArrowUp' && i > 0) onMove(qi, qi - 1);
                else if (e.key === 'ArrowDown' && i < tracks.length - 1) onMove(qi, qi + 1);
                else if (e.key === 'Delete' || e.key === 'Backspace') onRemove(qi);
                else return;
                e.preventDefault();
              }}
            >
              <IconDragHandle size={24} />
            </button>
          </div>
        </div>
      ))}
    </>
  );
}
