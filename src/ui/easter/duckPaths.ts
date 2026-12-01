/**
 * Les 10 balades possibles du canard.
 * Coordonnées en fraction de l'écran (0 = gauche/haut, 1 = droite/bas).
 */

export type DuckStep =
  { walk: [x: number, y: number]; ms: number } | { hop: true } | { look: true } | { spin: true } | { quack: true };

export interface DuckPath {
  name: string;
  dropX: number;
  floorY: number;
  steps: DuckStep[];
  exit: 'left' | 'right';
}

export const DUCK_PATHS: DuckPath[] = [
  {
    name: 'Promenade',
    dropX: 0.3,
    floorY: 0.62,
    steps: [{ walk: [0.7, 0.62], ms: 1600 }, { look: true }, { walk: [0.5, 0.7], ms: 1000 }],
    exit: 'right',
  },
  {
    name: 'Coin-coin',
    dropX: 0.5,
    floorY: 0.55,
    steps: [{ quack: true }, { walk: [0.2, 0.6], ms: 1300 }, { hop: true }, { walk: [0.45, 0.66], ms: 1000 }],
    exit: 'left',
  },
  {
    name: 'Sauteur',
    dropX: 0.75,
    floorY: 0.7,
    steps: [
      { hop: true },
      { walk: [0.45, 0.7], ms: 1000 },
      { hop: true },
      { walk: [0.2, 0.62], ms: 1000 },
      { hop: true },
    ],
    exit: 'left',
  },
  {
    name: 'Tourbillon',
    dropX: 0.4,
    floorY: 0.6,
    steps: [{ walk: [0.6, 0.6], ms: 900 }, { spin: true }, { walk: [0.35, 0.72], ms: 1200 }, { quack: true }],
    exit: 'right',
  },
  {
    name: 'Zigzag',
    dropX: 0.2,
    floorY: 0.5,
    steps: [
      { walk: [0.5, 0.6], ms: 900 },
      { walk: [0.3, 0.7], ms: 900 },
      { walk: [0.65, 0.78], ms: 1000 },
    ],
    exit: 'right',
  },
  {
    name: 'Curieux',
    dropX: 0.6,
    floorY: 0.65,
    steps: [{ look: true }, { walk: [0.78, 0.6], ms: 700 }, { look: true }, { walk: [0.3, 0.65], ms: 1500 }],
    exit: 'left',
  },
  {
    name: 'Timide',
    dropX: 0.85,
    floorY: 0.58,
    steps: [{ walk: [0.55, 0.62], ms: 1300 }, { quack: true }, { look: true }, { walk: [0.75, 0.66], ms: 900 }],
    exit: 'right',
  },
  {
    name: 'Danse',
    dropX: 0.5,
    floorY: 0.66,
    steps: [
      { spin: true },
      { hop: true },
      { walk: [0.3, 0.66], ms: 1000 },
      { spin: true },
      { walk: [0.55, 0.7], ms: 800 },
    ],
    exit: 'right',
  },
  {
    name: 'Explorateur',
    dropX: 0.15,
    floorY: 0.75,
    steps: [{ walk: [0.45, 0.55], ms: 1500 }, { look: true }, { walk: [0.8, 0.68], ms: 1300 }],
    exit: 'right',
  },
  {
    name: 'Rebonds',
    dropX: 0.65,
    floorY: 0.6,
    steps: [
      { walk: [0.4, 0.6], ms: 1100 },
      { hop: true },
      { hop: true },
      { quack: true },
      { walk: [0.25, 0.68], ms: 700 },
    ],
    exit: 'left',
  },
];
