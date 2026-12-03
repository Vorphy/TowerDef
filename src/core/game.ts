import { Enemies } from './enemies';
import { PathMap, type MapDef } from './map';
import { WaveManager, type WaveSpec, type WavesDef } from './waves';

export interface GameConfig {
  startMana: number;
  /** Pasywny przyrost many na sekundę. */
  manaRegen: number;
  /** Koszt odesłania wroga, który dotarł do rdzenia: ułamek jego aktualnego HP. */
  banishCostPerHp: number;
  enemyCapacity: number;
  /** Ziarno RNG – symulacja jest deterministyczna. */
  seed: number;
}

export type GameState = 'playing' | 'won' | 'lost';

/** Prosty deterministyczny RNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stan rozgrywki. Czysta logika – bez renderera. Wołana co stały krok przez pętlę.
 *
 * Zasady etapu 1:
 * - Mana to waluta i życie jednocześnie.
 * - Wróg, który dojdzie do rdzenia, zostaje odesłany na start za cenę many (∝ jego HP).
 *   Jeśli many nie starczy – przegrana.
 * - Po wypuszczeniu wszystkich fal i wybiciu wrogów – wygrana.
 */
export class Game {
  readonly map: PathMap;
  readonly enemies: Enemies;
  readonly waves: WaveManager;
  mana: number;
  time = 0;
  state: GameState = 'playing';
  kills = 0;
  banished = 0;
  private readonly rand: () => number;

  constructor(mapDef: MapDef, wavesDef: WavesDef, readonly cfg: GameConfig) {
    this.map = new PathMap(mapDef);
    this.enemies = new Enemies(cfg.enemyCapacity);
    this.waves = new WaveManager(wavesDef);
    this.mana = cfg.startMana;
    this.rand = rng(cfg.seed);
  }

  /** Koszt odesłania wroga o indeksie i. */
  banishCost(i: number): number {
    return this.enemies.hp[i] * this.cfg.banishCostPerHp;
  }

  callWaveEarly() {
    if (this.state !== 'playing') return;
    this.mana += this.waves.callEarly();
  }

  /** Zadaje obrażenia wrogowi (po pancerzu). Zwraca true, jeśli zabity. */
  damage(i: number, amount: number): boolean {
    const e = this.enemies;
    const dmg = Math.max(0, amount - e.armor[i]);
    e.hp[i] -= dmg;
    if (e.hp[i] <= 0) {
      this.mana += e.reward[i];
      this.kills++;
      e.remove(i);
      return true;
    }
    return false;
  }

  private spawn = (spec: WaveSpec) => {
    const lane = (this.rand() - 0.5) * 16;
    this.enemies.spawn(spec.type, spec.hp, spec.armor, spec.speed, spec.reward, lane);
  };

  private reachEnd = (i: number) => {
    const cost = this.banishCost(i);
    if (cost > this.mana) {
      this.mana = 0;
      this.state = 'lost';
      return;
    }
    this.mana -= cost;
    this.banished++;
    this.enemies.dist[i] = 0;
    this.enemies.seg[i] = 0;
  };

  tick(dt: number) {
    if (this.state !== 'playing') return;
    this.time += dt;
    this.mana += this.cfg.manaRegen * dt;
    this.waves.update(dt, this.spawn);
    this.enemies.move(this.map, dt, this.reachEnd);
    if (this.state === 'playing' && this.waves.allSpawned && this.enemies.count === 0) this.state = 'won';
  }
}
