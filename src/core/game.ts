import { Enemies } from './enemies';
import { bloodboundMult, COLORS, combine, createGem, type Color, type Gem } from './gems';
import { SpatialGrid } from './grid';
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
  /** Ile many wraca za sprzedany klejnot (ułamek ceny). */
  gemSellRatio: number;
  inventorySize: number;
  projectileSpeed: number;
  projectileCapacity: number;
}

/** Parametry efektów klejnotów (wspólne, nie zależą od stopnia). */
export const EFFECTS = {
  /** Trucizna: czas działania (s). Siła = stat `poison` w obrażeniach/s, ignoruje pancerz. */
  poisonTime: 5,
  /** Spowolnienie: czas działania (s), maksymalne spowolnienie. */
  slowTime: 2,
  slowCap: 0.9,
  /** Łańcuch: zasięg przeskoku (px), osłabienie każdego kolejnego przeskoku, limit przeskoków. */
  chainRange: 2.5 * TILE,
  chainFalloff: 0.7,
  chainMax: 10,
};

/** Wydajność: ile pocisków na sekundę maksymalnie wystrzeli wieża (nadwyżka mnoży siłę pocisku). */
export const MAX_SHOTS_PER_SECOND = 10;
/** Co ile sekund wieża ponownie wybiera najlepszy cel (w międzyczasie trzyma obecny). */
export const RETARGET_INTERVAL = 0.25;

export type GameState = 'playing' | 'won' | 'lost';

/** Gdzie leży klejnot: w slocie ekwipunku albo w wieży (indeks w `towers`). */
export type GemLoc = { kind: 'slot'; i: number } | { kind: 'tower'; i: number };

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

/** Odcinek przeskoku łańcucha – zdarzenie dla renderera (efekt wizualny). */
export interface ChainFx { x1: number; y1: number; x2: number; y2: number; color: number }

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
  /** Siatka przestrzenna wrogów – przebudowywana co krok po ruchu. */
  readonly grid: SpatialGrid;
  readonly inventory: (Gem | null)[];
  /** Indeks wieży na kratce albo -1. */
  readonly towerAt: Int32Array;
  /** Rośnie przy każdej zmianie wież/klejnotów – UI wie, kiedy przerysować. */
  towersVersion = 0;
  /** Zdarzenia wizualne (renderer je zabiera i czyści). */
  readonly chainFx: ChainFx[] = [];
  mana: number;
  time = 0;
  state: GameState = 'playing';
  kills = 0;
  banished = 0;
  private readonly rand: () => number;
  private readonly chainHit = new Set<number>();

  constructor(mapDef: MapDef, wavesDef: WavesDef, readonly cfg: GameConfig) {
    this.map = new PathMap(mapDef);
    this.enemies = new Enemies(cfg.enemyCapacity);
    this.projectiles = new Projectiles(cfg.projectileCapacity);
    this.grid = new SpatialGrid(mapDef.cols * TILE, mapDef.rows * TILE, 2 * TILE, cfg.enemyCapacity);
    this.waves = new WaveManager(wavesDef);
    this.towerAt = new Int32Array(mapDef.cols * mapDef.rows).fill(-1);
    this.inventory = new Array(cfg.inventorySize).fill(null);
    this.mana = cfg.startMana;
    this.rand = rng(cfg.seed);
  }

  // ---------- Wieże ----------

  get nextTowerCost(): number {
    return this.cfg.towerCost * Math.pow(this.cfg.towerCostGrowth, this.towers.length);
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
    this.towers.push({ c, r, x: (c + 0.5) * TILE, y: (r + 0.5) * TILE, gem: null, cooldown: 0, targeting: 'first', kills: 0, targetId: 0, targetIdx: -1, retarget: 0 });
    this.towersVersion++;
    return null;
  }

  towerIndexAt(c: number, r: number): number {
    if (c < 0 || r < 0 || c >= this.map.cols || r >= this.map.rows) return -1;
    return this.towerAt[r * this.map.cols + c];
  }

  towerAtTile(c: number, r: number): Tower | null {
    const i = this.towerIndexAt(c, r);
    return i >= 0 ? this.towers[i] : null;
  }

  setTargeting(t: Tower, mode: Targeting) {
    t.targeting = mode;
    t.targetId = 0;
  }

  // ---------- Klejnoty ----------

  gemPrice(value: number): number {
    return value * this.cfg.gemCost;
  }

  /** Koszt ulepszenia klejnotu (= dokupienie identycznej kopii). */
  upgradeCost(gem: Gem | null): number {
    return gem ? this.gemPrice(gem.value) : Infinity;
  }

  sellValue(gem: Gem): number {
    return this.gemPrice(gem.value) * this.cfg.gemSellRatio;
  }

  getGem(loc: GemLoc): Gem | null {
    return loc.kind === 'slot' ? this.inventory[loc.i] ?? null : this.towers[loc.i]?.gem ?? null;
  }

  private setGem(loc: GemLoc, gem: Gem | null) {
    if (loc.kind === 'slot') this.inventory[loc.i] = gem;
    else {
      const t = this.towers[loc.i];
      t.gem = gem;
      t.cooldown = 0;
    }
    this.towersVersion++;
  }

  freeSlot(): number {
    return this.inventory.indexOf(null);
  }

  /**
   * Tworzy klejnot g1. Trafia do `target` (jeśli podany i pusty), inaczej do pierwszego wolnego slotu.
   * Zwraca błąd albo null.
   */
  createGem(color: Color, target?: GemLoc): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    let loc = target && !this.getGem(target) ? target : null;
    if (!loc) {
      const s = this.freeSlot();
      if (s < 0) return 'Ekwipunek pełny';
      loc = { kind: 'slot', i: s };
    }
    const cost = this.gemPrice(1);
    if (this.mana < cost) return 'Za mało many';
    this.mana -= cost;
    this.setGem(loc, createGem(color));
    return null;
  }

  /** Ulepszenie: klejnot łączony z identyczną kopią (stopień +1). */
  upgradeGem(loc: GemLoc): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    const gem = this.getGem(loc);
    if (!gem) return 'Tu nie ma klejnotu';
    const cost = this.upgradeCost(gem);
    if (this.mana < cost) return 'Za mało many';
    this.mana -= cost;
    // Kopia nie ma zabójstw – bloodbound zostaje przy oryginale.
    this.setGem(loc, combine(gem, { ...gem, kills: 0 }));
    return null;
  }

  /**
   * Przeniesienie klejnotu. Na puste miejsce – przenosi; na zajęte – łączy oba w miejscu docelowym.
   * Łączenie jest darmowe (mana została wydana przy tworzeniu klejnotów).
   */
  moveGem(from: GemLoc, to: GemLoc): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    if (from.kind === to.kind && from.i === to.i) return null;
    const a = this.getGem(from);
    if (!a) return 'Tu nie ma klejnotu';
    const b = this.getGem(to);
    this.setGem(from, null);
    this.setGem(to, b ? combine(b, a) : a);
    return null;
  }

  /** Zamiana miejscami (bez łączenia). */
  swapGems(from: GemLoc, to: GemLoc): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    const a = this.getGem(from);
    const b = this.getGem(to);
    this.setGem(from, b);
    this.setGem(to, a);
    return null;
  }

  sellGem(loc: GemLoc): ActionResult {
    if (this.state !== 'playing') return 'Gra skończona';
    const gem = this.getGem(loc);
    if (!gem) return 'Tu nie ma klejnotu';
    this.mana += this.sellValue(gem);
    this.setGem(loc, null);
    return null;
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
    return this.applyRaw(i, Math.max(0, amount - e.armor[i]));
  }

  /** Obrażenia bez pancerza (trucizna). */
  private applyRaw(i: number, dmg: number): boolean {
    const e = this.enemies;
    e.hp[i] -= dmg;
    if (e.hp[i] <= 0) {
      this.mana += e.reward[i];
      this.kills++;
      e.remove(i);
      return true;
    }
    return false;
  }

  private creditKill(src: number) {
    const t = this.towers[src];
    if (!t) return;
    t.kills++;
    if (t.gem) t.gem.kills++;
  }

  /**
   * Trafienie wroga i pociskiem z wieży `src`: efekty klejnotu, obrażenia, łańcuch.
   * Efekty czytamy z klejnotu, który jest w wieży w chwili trafienia.
   */
  private hit(i: number, dmg: number, src: number, chainDepth: number, mult = 1) {
    const e = this.enemies;
    const gem = this.towers[src]?.gem;
    const s = gem?.stats;
    if (s) {
      if (s.armorTear > 0) e.armor[i] -= s.armorTear * mult;
      if (s.poison > 0) {
        if (s.poison >= e.poisonDps[i] || e.poisonTime[i] <= 0) {
          e.poisonDps[i] = s.poison;
          e.poisonSrc[i] = src;
        }
        e.poisonTime[i] = EFFECTS.poisonTime;
      }
      if (s.slow > 0) {
        const amt = Math.min(EFFECTS.slowCap, s.slow);
        if (amt >= e.slowAmt[i] || e.slowTime[i] <= 0) e.slowAmt[i] = amt;
        e.slowTime[i] = EFFECTS.slowTime;
      }
      if (s.leech > 0) this.mana += s.leech * mult;
    }
    const x = e.x[i];
    const y = e.y[i];
    const id = e.id[i];
    if (this.damage(i, dmg)) this.creditKill(src);

    // Łańcuch: liczba przeskoków = część całkowita statu + szansa na jeszcze jeden.
    if (!s || s.chain <= 0 || chainDepth > 0) return;
    let jumps = Math.floor(s.chain) + (this.rand() < s.chain % 1 ? 1 : 0);
    jumps = Math.min(jumps, EFFECTS.chainMax);
    if (jumps === 0) return;
    const hitSet = this.chainHit;
    hitSet.clear();
    hitSet.add(id);
    let px = x, py = y, d = dmg;
    const color = COLORS.indexOf(gem!.colors[0]);
    for (let k = 0; k < jumps; k++) {
      const j = this.nearestNotHit(px, py, EFFECTS.chainRange, hitSet);
      if (j < 0) break;
      d *= EFFECTS.chainFalloff;
      hitSet.add(e.id[j]);
      const nx = e.x[j], ny = e.y[j];
      if (this.chainFx.length < 2000) this.chainFx.push({ x1: px, y1: py, x2: nx, y2: ny, color });
      this.hit(j, d, src, chainDepth + 1);
      px = nx;
      py = ny;
    }
  }

  private nnBest = -1;
  private nnD2 = 0;
  private nnSkip: Set<number> = new Set();
  private readonly nnVisit = (i: number, d2: number) => {
    if (d2 < this.nnD2 && !this.nnSkip.has(this.enemies.id[i])) {
      this.nnD2 = d2;
      this.nnBest = i;
    }
  };

  private nearestNotHit(x: number, y: number, range: number, skip: Set<number>): number {
    this.nnBest = -1;
    this.nnD2 = Infinity;
    this.nnSkip = skip;
    this.grid.query(this.enemies, x, y, range, this.nnVisit);
    return this.nnBest;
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

  /** Trucizna i spowolnienie. */
  private updateStatus(dt: number) {
    const e = this.enemies;
    for (let i = e.count - 1; i >= 0; i--) {
      if (e.slowTime[i] > 0) {
        e.slowTime[i] -= dt;
        e.speedMul[i] = e.slowTime[i] > 0 ? 1 - e.slowAmt[i] : 1;
      }
      if (e.poisonTime[i] > 0) {
        e.poisonTime[i] -= dt;
        const src = e.poisonSrc[i];
        if (this.applyRaw(i, e.poisonDps[i] * dt)) this.creditKill(src);
      }
    }
  }

  private fireTowers(dt: number) {
    const e = this.enemies;
    for (let ti = 0; ti < this.towers.length; ti++) {
      const t = this.towers[ti];
      const gem = t.gem;
      if (!gem) continue;
      t.cooldown -= dt;
      t.retarget -= dt;
      if (t.cooldown > 0) continue;
      const s = gem.stats;
      // Trzymaj obecny cel, dopóki żyje i jest w zasięgu; co RETARGET_INTERVAL wybierz najlepszy od nowa.
      let target = t.targetId && t.retarget > 0 ? e.indexOf(t.targetId, t.targetIdx) : -1;
      if (target >= 0) {
        const dx = e.x[target] - t.x;
        const dy = e.y[target] - t.y;
        if (dx * dx + dy * dy > s.range * s.range) target = -1;
      }
      if (target < 0) {
        target = findTarget(e, this.grid, t.x, t.y, s.range, t.targeting);
        t.retarget = RETARGET_INTERVAL;
      }
      if (target < 0) {
        t.targetId = 0;
        t.cooldown = 0; // gotowa do strzału, gdy ktoś wejdzie w zasięg
        continue;
      }
      t.targetId = e.id[target];
      t.targetIdx = target;
      const color = COLORS.indexOf(gem.colors[0]);
      const bb = bloodboundMult(gem);
      // Powyżej limitu strzałów/s jeden pocisk niesie kilka strzałów (mniej obiektów, ta sama siła).
      const mult = Math.max(1, s.fireRate / MAX_SHOTS_PER_SECOND);
      const interval = mult / s.fireRate;
      while (t.cooldown <= 0) {
        let dmg = (s.damageMin + this.rand() * (s.damageMax - s.damageMin)) * bb * mult;
        const crit = s.critChance > 0 && this.rand() < s.critChance;
        if (crit) dmg *= 1 + s.critMult;
        this.projectiles.spawn(t.x, t.y, t.targetId, target, e.x[target], e.y[target], dmg, color, crit, ti, mult);
        t.cooldown += interval;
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
        if (ti >= 0) this.hit(ti, p.damage[i], p.source[i], 0, p.mult[i]);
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
    this.updateStatus(dt);
    this.enemies.move(this.map, dt, this.reachEnd);
    if (this.state !== 'playing') return;
    this.grid.rebuild(this.enemies);
    this.fireTowers(dt);
    this.moveProjectiles(dt);
    if (this.waves.allSpawned && this.enemies.count === 0) this.state = 'won';
  }
}
