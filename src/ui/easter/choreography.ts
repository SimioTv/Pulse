import type { DuckPath } from './duckPaths';

/** Une pose du canard à un instant donné. (x, y) = position de ses pattes, en pixels. */
export interface Pose {
  t: number;
  x: number;
  y: number;
  rot: number;
  sx: number;
  sy: number;
  face: 1 | -1;
  /** Courbe d'accélération vers la pose suivante. */
  easing?: string;
}

export interface Choreography {
  poses: Pose[];
  /** Instants (ms) où le canard fait « coin ». */
  quacks: number[];
  /** Instants (ms) où il touche le sol (petite vibration). */
  landings: number[];
  total: number;
}

export const TARGET_MIN_MS = 5200;
export const TARGET_MAX_MS = 6800;

const EASE_IN = 'cubic-bezier(0.55, 0, 1, 0.45)';
const EASE_OUT = 'cubic-bezier(0, 0.55, 0.45, 1)';

function build(path: DuckPath, vw: number, vh: number, size: number, pace: number): Choreography & { fallMs: number } {
  const poses: Pose[] = [];
  const quacks: number[] = [];
  const landings: number[] = [];
  let p: Pose = { t: 0, x: path.dropX * vw, y: -8, rot: 0, sx: 1, sy: 1, face: 1 };
  const push = (dt: number, change: Partial<Omit<Pose, 't'>> = {}) => {
    p = { ...p, easing: undefined, ...change, t: p.t + dt };
    poses.push(p);
  };
  const ease = (e: string) => {
    poses[poses.length - 1].easing = e;
  };
  const d = (ms: number) => ms * pace;
  const floor = path.floorY * vh;

  // Chute depuis le haut de l'écran, écrasement, petit rebond.
  poses.push(p);
  ease(EASE_IN);
  push(620, { y: floor });
  landings.push(p.t);
  push(90, { sx: 1.25, sy: 0.75 });
  ease(EASE_OUT);
  push(180, { y: floor - 36, sx: 0.95, sy: 1.06 });
  ease(EASE_IN);
  push(170, { y: floor, sx: 1, sy: 1 });
  landings.push(p.t);
  push(80, { sx: 1.1, sy: 0.9 });
  push(110, { sx: 1, sy: 1 });
  const fallMs = p.t;

  const walk = (tx: number, ty: number, ms: number) => {
    const face: 1 | -1 = tx < p.x ? -1 : 1;
    if (face !== p.face) push(1, { face });
    const x0 = p.x;
    const y0 = p.y;
    const steps = Math.max(2, Math.round(ms / 170));
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const last = i === steps;
      push(ms / steps, {
        x: x0 + (tx - x0) * f,
        y: y0 + (ty - y0) * f - (last || i % 2 === 0 ? 0 : 3),
        rot: last ? 0 : i % 2 ? 8 : -8,
      });
    }
  };

  for (const step of path.steps) {
    if ('walk' in step) walk(step.walk[0] * vw, step.walk[1] * vh, d(step.ms));
    else if ('hop' in step) {
      const y = p.y;
      push(d(60), { sx: 1.15, sy: 0.85 });
      ease(EASE_OUT);
      push(d(210), { y: y - 48, sx: 0.92, sy: 1.1 });
      ease(EASE_IN);
      push(d(210), { y, sx: 1.2, sy: 0.8 });
      landings.push(p.t);
      push(d(120), { sx: 1, sy: 1 });
    } else if ('look' in step) {
      push(d(320));
      push(1, { face: p.face === 1 ? -1 : 1 });
      push(d(380));
      push(1, { face: p.face === 1 ? -1 : 1 });
      push(d(240));
    } else if ('spin' in step) {
      const y = p.y;
      push(d(80), { sy: 0.88 });
      ease(EASE_OUT);
      push(d(280), { y: y - 42, rot: 180, sy: 1 });
      ease(EASE_IN);
      push(d(280), { y, rot: 360 });
      landings.push(p.t);
      push(1, { rot: 0 }); // 360° = 0° : on remet le compteur à zéro sans saut visible
      push(d(90));
    } else {
      quacks.push(p.t);
      push(d(120), { rot: -6, sx: 1.08, sy: 1.08 });
      push(d(480));
      push(d(120), { rot: 0, sx: 1, sy: 1 });
    }
  }

  // Sortie par un côté de l'écran.
  const outX = path.exit === 'left' ? -size : vw + size;
  walk(outX, p.y, d(Math.min(1500, Math.max(700, Math.abs(outX - p.x) / 0.42))));

  return { poses, quacks, landings, total: p.t, fallMs };
}

/**
 * Calcule la balade complète. Les durées après la chute sont ajustées
 * pour que l'animation dure entre 5,2 et 6,8 s quelle que soit la balade.
 */
export function choreograph(path: DuckPath, vw: number, vh: number, size = 64): Choreography {
  const first = build(path, vw, vh, size, 1);
  const target = Math.min(TARGET_MAX_MS, Math.max(TARGET_MIN_MS, first.total));
  if (target === first.total) return first;
  const pace = (target - first.fallMs) / (first.total - first.fallMs);
  return build(path, vw, vh, size, pace);
}
