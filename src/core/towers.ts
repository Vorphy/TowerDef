import type { Enemies } from './enemies';
import type { Gem } from './gems';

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
}

/**
 * Wybiera cel w zasięgu według trybu celowania. Zwraca indeks wroga albo -1.
 * Liniowo po wszystkich wrogach – w etapie 4 zastąpimy to siatką przestrzenną.
 */
export function findTarget(e: Enemies, x: number, y: number, range: number, mode: Targeting): number {
  const r2 = range * range;
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < e.count; i++) {
    const dx = e.x[i] - x;
    const dy = e.y[i] - y;
    if (dx * dx + dy * dy > r2) continue;
    let score: number;
    switch (mode) {
      case 'first': score = e.dist[i]; break;
      case 'strongest': score = e.hp[i]; break;
      case 'weakest': score = -e.hp[i]; break;
      case 'fastest': score = e.speed[i] * e.speedMul[i]; break;
    }
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
