import cfgJ from '../data/game.json';
import mapJ from '../data/map1.json';
import wavesJ from '../data/waves.json';
import { Game, type GameConfig } from './game';
import { COLORS } from './gems';
import type { MapDef } from './map';
import type { WavesDef } from './waves';

/**
 * Scena testowa wydajności: N wrogów rozłożonych wzdłuż ścieżki (ogromne HP, nie giną)
 * oraz wieże z wysokimi klejnotami na polach przy ścieżce. Używana przez `npm run bench` i `?bench`.
 */
export function benchScene(enemies: number, towers: number, grade: number): Game {
  const g = new Game(mapJ as MapDef, wavesJ as WavesDef, { ...(cfgJ as GameConfig), enemyCapacity: enemies + 100 });
  g.mana = 1e300;
  const e = g.enemies;
  for (let k = 0; k < enemies; k++) {
    const i = e.spawn(k % 5, 1e12, 0, 30 + (k % 7) * 5, 0, ((k * 7919) % 17) - 8);
    e.dist[i] = (k / enemies) * g.map.length;
  }
  // Wieże na wolnych polach przy ścieżce.
  let placed = 0;
  for (let r = 0; r < g.map.rows && placed < towers; r++)
    for (let c = 0; c < g.map.cols && placed < towers; c++) {
      if (g.canBuildAt(c, r) !== null) continue;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => g.map.isPath(c + dc, r + dr));
      if (!near || (c + r) % 2) continue;
      g.buildTower(c, r);
      const loc = { kind: 'tower', i: placed } as const;
      g.createGem(COLORS[placed % COLORS.length], loc);
      for (let k = 1; k < grade; k++) g.upgradeGem(loc);
      placed++;
    }
  return g;
}
