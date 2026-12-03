import { describe, expect, it } from 'vitest';
import { Game, type GameConfig } from './game';
import { FixedLoop } from './loop';
import { PathMap, TILE, type MapDef } from './map';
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

const cfg: GameConfig = { startMana: 100, manaRegen: 0, banishCostPerHp: 0.5, enemyCapacity: 1000, seed: 1 };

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
