/**
 * Symulacja balansu: prosty bot-gracz rozgrywa prawdziwą mapę każdym kolorem klejnotu.
 * Uruchamiana tylko przez `npm run balance` (w `npm test` jest pomijana).
 *
 * Bot: stawia do 6 wież w ustalonych miejscach, wkłada klejnot g1, potem ulepsza najsłabszy
 * albo buduje kolejną wieżę, jeśli to tańsze. Nie miesza kolorów – to dolna granica tego, co osiągnie gracz.
 */
import { describe, it } from 'vitest';
import cfgJ from '../data/game.json';
import mapJ from '../data/map1.json';
import wavesJ from '../data/waves.json';
import { Game, type GameConfig } from './game';
import { COLORS, type Color } from './gems';
import type { MapDef } from './map';
import type { WavesDef } from './waves';

const SPOTS: [number, number][] = [[7, 4], [11, 14], [17, 5], [7, 14], [11, 5], [23, 15], [17, 15], [23, 10]];
const MAX_TOWERS = 6;

function play(color: Color, seed: number) {
  const g = new Game(mapJ as MapDef, wavesJ as WavesDef, { ...(cfgJ as GameConfig), seed });
  let t = 0;
  while (g.state === 'playing' && t < 3000) {
    for (let k = 0; k < 60; k++) g.tick(1 / 60);
    t++;
    const empty = g.towers.findIndex((x) => !x.gem);
    if (empty >= 0) { g.createGem(color, { kind: 'tower', i: empty }); continue; }
    let wi = -1;
    g.towers.forEach((x, i) => { if (wi < 0 || x.gem!.grade < g.towers[wi].gem!.grade) wi = i; });
    const weak = wi >= 0 ? g.towers[wi].gem : null;
    if (g.towers.length < MAX_TOWERS && (!weak || g.nextTowerCost + g.gemPrice(1) < g.upgradeCost(weak) * 1.5)) {
      const s = SPOTS[g.towers.length];
      if (g.mana >= g.nextTowerCost + g.gemPrice(1)) g.buildTower(s[0], s[1]);
    } else if (wi >= 0) g.upgradeGem({ kind: 'tower', i: wi });
  }
  return g;
}

// Bez @types/node: process czytamy przez globalThis.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

describe.runIf(env.npm_lifecycle_event === 'balance')('balans (bot)', () => {
  for (const color of COLORS) {
    it(color, () => {
      // Kilka ziaren – pojedyncza gra bota jest chaotyczna (jedna decyzja zmienia resztę przebiegu).
      const games = [1, 2, 3, 4, 5].map((seed) => play(color, seed));
      const wins = games.filter((g) => g.state === 'won').length;
      const waves = games.map((g) => (g.state === 'won' ? 'W' : g.waves.started)).join(' ');
      console.log(`${color.padEnd(7)} wygrane ${wins}/${games.length}  (fale: ${waves})`);
    });
  }
});
