import type { Enemies } from './enemies';
import type { Gem } from './gems';
import type { SpatialGrid } from './grid';

export const TARGETING = ['first', 'strongest', 'weakest', 'fastest'] as const;
export type Targeting = (typeof TARGETING)[number];

export const TARGETING_LABEL: Record<Targeting, string> = {
  first: 'Najbliżej rdzenia',
  strongest: 'Najwięcej HP',
  weakest: 'Najmniej HP',
  fastest: 'Najszybszy',
};

export interface Tower {
  c: number;
  r: number;
  /** Środek w px. */
  x: number;
  y: number;
  gem: Gem | null;
  /** Sekundy do następnego strzału. */
  cooldown: number;
  targeting: Targeting;
  kills: number;
  /** Aktualny cel (id wroga, 0 = brak) i ostatnio znany indeks – wieża trzyma cel, dopóki żyje i jest w zasięgu. */
  targetId: number;
  targetIdx: number;
  /** Sekundy do ponownego wyboru najlepszego celu. */
  retarget: number;
}

/** Wynik wyboru celu. Pola modułu zamiast obiektu – zero alokacji w gorącej pętli. */
let best = -1;
let bestScore = -Infinity;
let mode: Targeting = 'first';
let en: Enemies;

function visit(i: number) {
  let score: number;
  switch (mode) {
    case 'first': score = en.dist[i]; break;
    case 'strongest': score = en.hp[i]; break;
    case 'weakest': score = -en.hp[i]; break;
    case 'fastest': score = en.speed[i] * en.speedMul[i]; break;
  }
  if (score > bestScore) {
    bestScore = score;
    best = i;
  }
}

/** Wybiera cel w zasięgu według trybu celowania. Zwraca indeks wroga albo -1. */
export function findTarget(e: Enemies, grid: SpatialGrid, x: number, y: number, range: number, m: Targeting): number {
  best = -1;
  bestScore = -Infinity;
  mode = m;
  en = e;
  grid.query(e, x, y, range, visit);
  return best;
}
