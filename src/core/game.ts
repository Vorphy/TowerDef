import { Enemies } from './enemies';
import { COLORS, combine, createGem, type Color } from './gems';
import { PathMap, TILE, type MapDef } from './map';
import { Projectiles } from './projectiles';
import { findTarget, type Targeting, type Tower } from './towers';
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
  towerCost: number;
  /** Każda kolejna wieża jest droższa o ten mnożnik. */
  towerCostGrowth: number;
  /** Koszt klejnotu stopnia 1. Klejnot o wartości N (N × g1) kosztuje N × gemCost. */
  gemCost: number;
  projectileSpeed: number;
  projectileCapacity: number;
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

/** Wynik akcji gracza: null = OK, string = powód odmowy (do pokazania w UI). */
export type ActionResult = string | null;

/**
 * Stan rozgrywki. Czysta logika – bez renderera. Wołana co stały krok przez pętlę.
 *
 * - Mana to waluta i życie jednocześnie.
 * - Wróg, który dojdzie do rdzenia, zostaje odesłany na start za cenę many (∝ jego HP).
 *   Jeśli many nie starczy – przegrana.
 * - Po wypuszczeniu wszystkich fal i wybiciu wrogów – wygrana.
 */
export class Game {
  readonly map: PathMap;
  readonly enemies: Enemies;
  readonly projectiles: Projectiles;
  readonly waves: WaveManager;
  readonly towers: Tower[] = [];
  /** Indeks wieży na kratce albo -1. */
  readonly towerAt: Int32Array;
  /** Rośnie przy każdej zmianie wież/klejnotów – renderer wie, kiedy przerysować. */
  towersVersion = 0;
  mana: number;
  time = 0;
  state: GameState = 'playing';
  kills = 0;
  banished = 0;
  private readonly rand: () => number;

  constructor(mapDef: MapDef, wavesDef: WavesDef, readonly cfg: GameConfig) {
    this.map = new PathMap(mapDef);
    this.enemies = new Enemies(cfg.enemyCapacity);
    this.projectiles = new Projectiles(cfg.projectileCapacity);
    this.waves = new WaveManager(wavesDef);
    this.towerAt = new Int32Array(mapDef.cols * mapDef.rows).fill(-1);
    this.mana = cfg.startMana;
    this.rand = rng(cfg.seed);
  }

  // ---------- Akcje gracza ----------

  get nextTowerCost(): number {
    return this.cfg.towerCost * Math.pow(this.cfg.towerCostGrowth, this.towers.length);
  }

  gemPrice(value: number): number {
    return value * this.cfg.gemCost;
  }

  /** Koszt ulepszenia klejnotu w wieży (= dokupienie identycznej kopii). */
  upgradeCost(t: Tower): number {
    return t.gem ? this.gemPrice(t.gem.value) : Infinity;
  }

  canBuildAt(c: number, r: number): ActionResult {
    if (c < 0 || r < 0 || c >= this.map.cols || r >= this.map.rows) return 'Poza planszą';
    if (this.map.isPath(c, r)) return 'Nie można budować na ścieżce';
    if (this.towerAt[r * this.map.cols + c] >= 0) return 'Tu już stoi wieża';
    return null;
  }

  buildTower(c: number, r: number): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    const err = this.canBuildAt(c, r);
    if (err) return err;
    const cost = this.nextTowerCost;
    if (this.mana < cost) return 'Za mało many';
    this.mana -= cost;
    this.towerAt[r * this.map.cols + c] = this.towers.length;
    this.towers.push({
      c, r,
      x: (c + 0.5) * TILE,
      y: (r + 0.5) * TILE,
      gem: null,
      cooldown: 0,
      targeting: 'first',
      kills: 0,
    });
    this.towersVersion++;
    return null;
  }

  towerAtTile(c: number, r: number): Tower | null {
    if (c < 0 || r < 0 || c >= this.map.cols || r >= this.map.rows) return null;
    const i = this.towerAt[r * this.map.cols + c];
    return i >= 0 ? this.towers[i] : null;
  }

  /** Tworzy klejnot g1 danego koloru i wkłada go do pustej wieży. */
  placeNewGem(t: Tower, color: Color): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    if (t.gem) return 'Wieża ma już klejnot – możesz go ulepszyć';
    const cost = this.gemPrice(1);
    if (this.mana < cost) return 'Za mało many';
    this.mana -= cost;
    t.gem = createGem(color);
    t.cooldown = 0;
    this.towersVersion++;
    return null;
  }

  /** Ulepszenie: klejnot łączony z identyczną kopią (stopień +1). */
  upgradeGem(t: Tower): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    if (!t.gem) return 'Wieża nie ma klejnotu';
    const cost = this.upgradeCost(t);
    if (this.mana < cost) return 'Za mało many';
    this.mana -= cost;
    t.gem = combine(t.gem, t.gem);
    this.towersVersion++;
    return null;
  }

  setTargeting(t: Tower, mode: Targeting) {
    t.targeting = mode;
  }

  callWaveEarly() {
    if (this.state !== 'playing') return;
    this.mana += this.waves.callEarly();
  }

  // ---------- Symulacja ----------

  /** Koszt odesłania wroga o indeksie i. */
  banishCost(i: number): number {
    return this.enemies.hp[i] * this.cfg.banishCostPerHp;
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

  private fireTowers(dt: number) {
    const e = this.enemies;
    for (let ti = 0; ti < this.towers.length; ti++) {
      const t = this.towers[ti];
      const gem = t.gem;
      if (!gem) continue;
      t.cooldown -= dt;
      if (t.cooldown > 0) continue;
      const s = gem.stats;
      const target = findTarget(e, t.x, t.y, s.range, t.targeting);
      if (target < 0) {
        t.cooldown = 0; // gotowa do strzału, gdy ktoś wejdzie w zasięg
        continue;
      }
      // Przy bardzo dużej szybkostrzelności kilka strzałów w jednym kroku.
      const color = COLORS.indexOf(gem.colors[0]);
      while (t.cooldown <= 0) {
        let dmg = s.damageMin + this.rand() * (s.damageMax - s.damageMin);
        const crit = s.critChance > 0 && this.rand() < s.critChance;
        if (crit) dmg *= 1 + s.critMult;
        this.projectiles.spawn(t.x, t.y, e.id[target], target, e.x[target], e.y[target], dmg, color, crit, ti);
        t.cooldown += 1 / s.fireRate;
      }
    }
  }

  private moveProjectiles(dt: number) {
    const p = this.projectiles;
    const e = this.enemies;
    const step = this.cfg.projectileSpeed * dt;
    // Od końca: usunięcie przenosi ostatni pocisk na miejsce bieżącego, który już był przetworzony.
    for (let i = p.count - 1; i >= 0; i--) {
      const ti = e.indexOf(p.targetId[i], p.targetIdx[i]);
      if (ti >= 0) {
        p.targetIdx[i] = ti;
        p.tx[i] = e.x[ti];
        p.ty[i] = e.y[ti];
      }
      const dx = p.tx[i] - p.x[i];
      const dy = p.ty[i] - p.y[i];
      const d = Math.hypot(dx, dy);
      if (d <= step) {
        if (ti >= 0 && this.damage(ti, p.damage[i])) this.towers[p.source[i]].kills++;
        p.remove(i);
      } else {
        p.x[i] += (dx / d) * step;
        p.y[i] += (dy / d) * step;
      }
    }
  }

  tick(dt: number) {
    if (this.state !== 'playing') return;
    this.time += dt;
    this.mana += this.cfg.manaRegen * dt;
    this.waves.update(dt, this.spawn);
    this.enemies.move(this.map, dt, this.reachEnd);
    if (this.state !== 'playing') return;
    this.fireTowers(dt);
    this.moveProjectiles(dt);
    if (this.waves.allSpawned && this.enemies.count === 0) this.state = 'won';
  }
}
