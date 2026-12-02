import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { vibrate } from '../haptics';
import { choreograph, type Pose } from './choreography';
import { DUCK_PATHS } from './duckPaths';
import { t } from '../../i18n';

const SIZE = 64;
let lastPath = -1;

function pickPath() {
  let i = Math.floor(Math.random() * DUCK_PATHS.length);
  if (i === lastPath) i = (i + 1) % DUCK_PATHS.length; // jamais deux fois la même balade d'affilée
  lastPath = i;
  return DUCK_PATHS[i];
}

/** Canard en plastique, dessiné pour Pulse (regarde vers la droite). */
function DuckArt() {
  return (
    <svg width={SIZE} height={SIZE} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M6 30Q10 24 16 30Q22 34 32 34L44 33Q56 34 56 44Q55 56 34 57Q12 57 8 46Q5 38 6 30Z" fill="#FFD23F" />
      <path d="M9 47Q14 56 34 57Q52 56 55 47Q46 52 32 52Q17 52 9 47Z" fill="#F2B705" />
      <circle cx="42" cy="22" r="12" fill="#FFD23F" />
      <path d="M22 40Q30 35 40 41Q34 50 24 47Q20 44 22 40Z" fill="#F2B705" />
      <path d="M52 20Q62 19 62 24Q59 28 51 27Z" fill="#FF8552" />
      <path d="M51 24Q57 25 61 24Q59 28 51 27Z" fill="#FF4D5A" />
      <circle cx="46.5" cy="26" r="2.4" fill="#FF4D5A" opacity="0.35" />
      <circle cx="45" cy="18" r="2.6" fill="#141A24" />
      <circle cx="45.9" cy="17.1" r="0.9" fill="#fff" />
    </svg>
  );
}

const move = (p: Pose) => ({
  offset: 0,
  transform: `translate(${p.x - SIZE / 2}px, ${p.y - SIZE}px)`,
  easing: p.easing ?? 'linear',
});
const body = (p: Pose) => ({
  offset: 0,
  transform: `rotate(${p.rot}deg) scale(${p.face * p.sx}, ${p.sy})`,
  easing: p.easing ?? 'linear',
});

/** Fait tomber le canard, le promène 5 à 7 s puis le laisse sortir par un côté. */
export function Duck({ onDone }: { onDone: () => void }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [quack, setQuack] = useState(false);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const reduced = document.documentElement.dataset.motion === 'reduced';

    let anims: Animation[];
    if (reduced) {
      // Animations réduites : il apparaît en fondu, fait « coin », puis s'efface.
      const at = `translate(${window.innerWidth / 2 - SIZE / 2}px, ${window.innerHeight * 0.6 - SIZE}px)`;
      const fade = [
        { transform: at, opacity: 0 },
        { transform: at, opacity: 1, offset: 0.15 },
        { transform: at, opacity: 1, offset: 0.85 },
        { transform: at, opacity: 0 },
      ];
      anims = [o.animate(fade, { duration: 2600, fill: 'forwards' })];
      timers.push(
        setTimeout(() => setQuack(true), 500),
        setTimeout(() => setQuack(false), 1500),
      );
    } else {
      const c = choreograph(pickPath(), window.innerWidth, window.innerHeight, SIZE);
      const frames = (f: (p: Pose) => Keyframe) => c.poses.map((p) => ({ ...f(p), offset: p.t / c.total }));
      anims = [
        o.animate(frames(move), { duration: c.total, fill: 'forwards' }),
        i.animate(frames(body), { duration: c.total, fill: 'forwards' }),
      ];
      for (const t of c.quacks) {
        timers.push(
          setTimeout(() => setQuack(true), t),
          setTimeout(() => setQuack(false), t + 700),
        );
      }
      for (const t of c.landings) timers.push(setTimeout(() => vibrate(6), t));
    }
    anims[0].onfinish = onDone;
    return () => {
      timers.forEach(clearTimeout);
      anims.forEach((a) => a.cancel());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule balade par apparition
  }, []);

  return createPortal(
    <div className="duck" ref={outer} aria-hidden="true">
      <div className="duck__body" ref={inner}>
        <DuckArt />
      </div>
      {quack && <span className="duck__quack">{t('duck.quack')}</span>}
    </div>,
    document.body,
  );
}
