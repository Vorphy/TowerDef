import { describe, expect, it } from 'vitest';
import { Game, type GameConfig } from './game';
import { FixedLoop } from './loop';
import { PathMap, TILE, type MapDef } from './map';
import { dps } from './gems';
import { findTarget } from './towers';
import { waveSpec, type WavesDef } from './waves';

const map: MapDef = { name: 't', cols: 10, rows: 5, path: [[0, 2], [5, 2], [5, 4], [9, 4]] };

const waves: WavesDef = {
  total: 3,
  firstDelay: 1,
  interval: 10,
  spawnGap: 0.5,
  base: { hp: 10, speed: 64, armor: 0, count: 4, reward: 5 },
  growth: { hp: 2, armor: 1, reward: 1 },
  earlyBonusPerSecond: 1,
  types: [{ name: 'n', hp: 1, speed: 1, armor: 0, count: 1, reward: 1, color: '#fff', size: 0.3 }],
  pattern: [0],
};

const cfg: GameConfig = {
  startMana: 100, manaRegen: 0, banishCostPerHp: 0.5, enemyCapacity: 1000, seed: 1,
  towerCost: 50, towerCostGrowth: 2, gemCost: 20, gemSellRatio: 0.5, inventorySize: 4, projectileSpeed: 400, projectileCapacity: 1000,
};

function run(game: Game, seconds: number) {
  const loop = new FixedLoop((dt) => game.tick(dt));
  for (let t = 0; t < seconds; t += 0.1) loop.advance(0.1);
}

describe('mapa', () => {
  it('liczy długość ścieżki i oznacza kratki', () => {
    const m = new PathMap(map);
    expect(m.length).toBe((5 + 2 + 4) * TILE);
    expect(m.isPath(3, 2)).toBe(true);
    expect(m.isPath(5, 3)).toBe(true);
    expect(m.isPath(3, 3)).toBe(false);
  });

  it('lokalizuje punkt na ścieżce', () => {
    const m = new PathMap(map);
    const out = { x: 0, y: 0 };
    m.locate(6 * TILE, 0, out); // 5 kratek w prawo + 1 w dół
    expect(out.x).toBeCloseTo(5.5 * TILE);
    expect(out.y).toBeCloseTo(3.5 * TILE);
  });

  it('odrzuca ukośne odcinki', () => {
    expect(() => new PathMap({ ...map, path: [[0, 0], [2, 2]] })).toThrow();
  });
});

describe('fale', () => {
  it('HP rośnie wykładniczo', () => {
    expect(waveSpec(waves, 0).hp).toBe(10);
    expect(waveSpec(waves, 2).hp).toBe(40);
  });

  it('wezwanie fali wcześniej daje bonus i startuje falę', () => {
    const g = new Game(map, waves, cfg);
    g.callWaveEarly();
    expect(g.waves.started).toBe(1);
    expect(g.mana).toBeGreaterThan(100);
  });
});

describe('gra', () => {
  it('wróg u rdzenia kosztuje manę i wraca na start', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 1000 });
    run(g, 1 + 0.1); // pierwszy wróg wychodzi
    expect(g.enemies.count).toBeGreaterThan(0);
    run(g, 6); // ścieżka 11 kratek przy 2 kratkach/s ≈ 5.5 s
    expect(g.banished).toBeGreaterThan(0);
    expect(g.mana).toBeLessThan(1000);
  });

  it('brak many na odesłanie = przegrana', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 1 });
    run(g, 10);
    expect(g.state).toBe('lost');
  });

  it('zabicie wszystkich wrogów wszystkich fal = wygrana', () => {
    const g = new Game(map, waves, cfg);
    const loop = new FixedLoop((dt) => {
      g.tick(dt);
      for (let i = g.enemies.count - 1; i >= 0; i--) g.damage(i, 1e9);
    });
    for (let t = 0; t < 40 && g.state === 'playing'; t += 0.1) loop.advance(0.1);
    expect(g.state).toBe('won');
    expect(g.kills).toBe(12);
  });

  it('pancerz zmniejsza obrażenia', () => {
    const g = new Game(map, waves, cfg);
    const i = g.enemies.spawn(0, 10, 3, 10, 1, 0);
    g.damage(i, 5);
    expect(g.enemies.hp[i]).toBe(8);
  });

  it('symulacja jest deterministyczna niezależnie od prędkości', () => {
    const a = new Game(map, waves, cfg);
    const b = new Game(map, waves, cfg);
    const lb = new FixedLoop((dt) => b.tick(dt));
    lb.speed = 9;
    let steps = 0;
    for (let k = 0; k < 10; k++) steps += lb.advance(0.1); // ~9 s przy x9
    for (let k = 0; k < steps; k++) a.tick(lb.dt); // ta sama liczba kroków przy x1
    expect(steps).toBeGreaterThan(500);
    expect(b.enemies.count).toBe(a.enemies.count);
    expect(Array.from(b.enemies.dist.slice(0, b.enemies.count))).toEqual(Array.from(a.enemies.dist.slice(0, a.enemies.count)));
  });
});

describe('wieże', () => {
  it('budowa kosztuje manę, kolejna wieża drożeje, nie da się budować na ścieżce', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 1000 });
    expect(g.buildTower(0, 2)).toMatch(/ścieżce/);
    expect(g.buildTower(1, 1)).toBeNull();
    expect(g.mana).toBe(950);
    expect(g.nextTowerCost).toBe(100);
    expect(g.buildTower(1, 1)).toMatch(/już stoi/);
    expect(g.buildTower(2, 1)).toBeNull();
    expect(g.mana).toBe(850);
  });

  it('brak many blokuje budowę', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 10 });
    expect(g.buildTower(1, 1)).toMatch(/many/);
    expect(g.towers.length).toBe(0);
  });

  it('klejnot w wieży i ulepszenie (koszt = wartość klejnotu)', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 1000 });
    g.buildTower(1, 1);
    const t = g.towers[0];
    const T = { kind: 'tower', i: 0 } as const;
    expect(g.upgradeGem(T)).toMatch(/nie ma/);
    expect(g.createGem('red', T)).toBeNull();
    expect(g.mana).toBe(1000 - 50 - 20);
    expect(g.upgradeGem(T)).toBeNull(); // g1 → g2 za 1 × 20
    expect(g.upgradeGem(T)).toBeNull(); // g2 → g3 za 2 × 20
    expect(t.gem!.grade).toBe(3);
    expect(t.gem!.value).toBe(4);
    expect(g.mana).toBe(1000 - 50 - 20 - 20 - 40);
  });

  it('wieża z klejnotem zabija wrogów i dostaje zabójstwa', () => {
    const g = new Game(map, { ...waves, total: 1 }, { ...cfg, startMana: 1000 });
    g.buildTower(3, 1); // tuż przy ścieżce (wiersz 2)
    g.createGem('yellow', { kind: 'tower', i: 0 });
    for (let k = 0; k < 5; k++) g.upgradeGem({ kind: 'tower', i: 0 });
    run(g, 20);
    expect(g.kills).toBe(4);
    expect(g.towers[0].kills).toBe(4);
    expect(g.state).toBe('won');
  });

  it('celowanie wybiera wroga wg trybu', () => {
    const g = new Game(map, waves, cfg);
    const e = g.enemies;
    const a = e.spawn(0, 50, 0, 10, 1, 0);
    const b = e.spawn(0, 10, 0, 90, 1, 0);
    const c = e.spawn(0, 30, 0, 20, 1, 0);
    e.dist[a] = 5; e.dist[b] = 1; e.dist[c] = 9;
    for (const i of [a, b, c]) { e.x[i] = 100; e.y[i] = 100; }
    g.grid.rebuild(e);
    expect(findTarget(e, g.grid, 100, 100, 50, 'first')).toBe(c);
    expect(findTarget(e, g.grid, 100, 100, 50, 'strongest')).toBe(a);
    expect(findTarget(e, g.grid, 100, 100, 50, 'weakest')).toBe(b);
    expect(findTarget(e, g.grid, 100, 100, 50, 'fastest')).toBe(b);
    expect(findTarget(e, g.grid, 300, 150, 50, 'first')).toBe(-1);
  });

  it('pocisk trafia właściwego wroga po przetasowaniu indeksów', () => {
    const g = new Game(map, waves, cfg);
    const e = g.enemies;
    const a = e.spawn(0, 100, 0, 0, 1, 0);
    const b = e.spawn(0, 100, 0, 0, 1, 0);
    e.x[a] = 10; e.y[a] = 10; e.x[b] = 20; e.y[b] = 10;
    const idB = e.id[b];
    g.projectiles.spawn(20, 10, idB, b, 20, 10, 7, 0, false, 0);
    g.towers.push({ c: 0, r: 0, x: 0, y: 0, gem: null, cooldown: 0, targeting: 'first', kills: 0, targetId: 0, targetIdx: -1, retarget: 0 });
    e.remove(a); // b przesuwa się na indeks 0
    expect(e.indexOf(idB, b)).toBe(0);
    g['moveProjectiles'](1 / 60);
    expect(e.hp[0]).toBe(93);
  });
});

describe('ekwipunek i łączenie', () => {
  const S = (i: number) => ({ kind: 'slot', i }) as const;
  const T = (i: number) => ({ kind: 'tower', i }) as const;

  it('nowy klejnot trafia do pierwszego wolnego slotu, pełny ekwipunek blokuje', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 1000 });
    for (let k = 0; k < 4; k++) expect(g.createGem('green')).toBeNull();
    expect(g.createGem('green')).toMatch(/pełny/);
    expect(g.inventory.every((x) => x?.grade === 1)).toBe(true);
  });

  it('klejnot na zajęty klejnot = połączenie, na puste = przeniesienie', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 1000 });
    g.buildTower(1, 1);
    g.createGem('yellow');
    g.createGem('orange');
    expect(g.moveGem(S(0), T(0))).toBeNull();
    expect(g.inventory[0]).toBeNull();
    expect(g.towers[0].gem!.colors).toEqual(['yellow']);
    expect(g.moveGem(S(1), T(0))).toBeNull();
    const gem = g.towers[0].gem!;
    expect(gem.grade).toBe(2);
    expect(gem.colors.sort()).toEqual(['orange', 'yellow']);
    expect(gem.value).toBe(2);
    expect(g.moveGem(T(0), S(3))).toBeNull();
    expect(g.towers[0].gem).toBeNull();
    expect(g.inventory[3]!.grade).toBe(2);
  });

  it('sprzedaż zwraca część ceny, zamiana nie łączy', () => {
    const g = new Game(map, waves, { ...cfg, startMana: 1000 });
    g.createGem('red');
    g.createGem('blue');
    expect(g.swapGems(S(0), S(1))).toBeNull();
    expect(g.inventory[0]!.colors).toEqual(['blue']);
    const before = g.mana;
    expect(g.sellGem(S(0))).toBeNull();
    expect(g.mana).toBe(before + 10);
    expect(g.inventory[0]).toBeNull();
  });
});

describe('efekty klejnotów', () => {
  /** Wróg stoi w miejscu przy wieży, wieża ma klejnot danego koloru. */
  function setup(color: Parameters<Game['createGem']>[0], hp = 1e6, armor = 0) {
    const g = new Game(map, waves, { ...cfg, startMana: 1e9 });
    g.buildTower(3, 1);
    g.createGem(color, { kind: 'tower', i: 0 });
    const i = g.enemies.spawn(0, hp, armor, 0, 1, 0);
    g.enemies.dist[i] = 3 * TILE; // kratka (3,2), tuż pod wieżą
    return g;
  }

  it('zielony: trucizna zadaje obrażenia w czasie, mimo pancerza', () => {
    const g = setup('green', 1e6, 1e5);
    run(g, 1);
    const hp1 = g.enemies.hp[0];
    expect(g.enemies.poisonTime[0]).toBeGreaterThan(0);
    expect(hp1).toBeLessThan(1e6); // pociski nie przebiją pancerza 1e5, trucizna tak
  });

  it('niebieski: spowolnienie', () => {
    const g = setup('blue');
    g.enemies.speed[0] = 10;
    run(g, 1);
    expect(g.enemies.speedMul[0]).toBeCloseTo(1 - g.towers[0].gem!.stats.slow);
  });

  it('fioletowy: zdziera pancerz', () => {
    const g = setup('purple', 1e6, 50);
    run(g, 2);
    expect(g.enemies.armor[0]).toBeLessThan(50);
  });

  it('pomarańczowy: każde trafienie daje manę', () => {
    const g = setup('orange');
    const before = g.mana;
    run(g, 2);
    expect(g.mana).toBeGreaterThan(before);
  });

  it('czerwony: łańcuch trafia kolejnych wrogów', () => {
    const g = setup('red');
    for (let k = 0; k < 4; k++) g.upgradeGem({ kind: 'tower', i: 0 }); // chain > 1
    for (let k = 0; k < 3; k++) {
      const j = g.enemies.spawn(0, 1e6, 0, 0, 1, 0);
      g.enemies.dist[j] = (3 + 0.3 * (k + 1)) * TILE;
    }
    run(g, 2);
    const damaged = Array.from(g.enemies.hp.slice(0, g.enemies.count)).filter((h) => h < 1e6).length;
    expect(damaged).toBeGreaterThan(1);
    expect(g.chainFx.length).toBeGreaterThan(0);
  });

  it('czarny: bloodbound – zabójstwa zwiększają obrażenia', () => {
    const g = setup('black');
    const gem = g.towers[0].gem!;
    const before = dps(gem);
    gem.kills = 100;
    expect(dps(gem)).toBeCloseTo(before * (1 + gem.stats.bloodbound * 10));
    // Ulepszenie zachowuje zabójstwa (kopia ich nie ma).
    g.upgradeGem({ kind: 'tower', i: 0 });
    expect(g.towers[0].gem!.kills).toBe(100);
  });
});
