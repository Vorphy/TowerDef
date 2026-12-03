import { describe, expect, it } from 'vitest';
import { combine, combineKind, createGem } from './gems';

describe('łączenie klejnotów', () => {
  it('rozpoznaje typ łączenia po różnicy stopni', () => {
    expect(combineKind(3, 3)).toBe('EQ');
    expect(combineKind(4, 3)).toBe('D1');
    expect(combineKind(2, 6)).toBe('GN');
  });

  it('dwa takie same g1 dają g2 wg współczynników EQ', () => {
    const g1 = createGem('red');
    const g2 = combine(g1, g1);
    expect(g2.grade).toBe(2);
    expect(g2.value).toBe(2);
    expect(g2.stats.chain).toBeCloseTo((0.88 + 0.5) * g1.stats.chain);
    expect(g2.stats.range).toBeCloseTo((0.694 + 0.388) * g1.stats.range);
  });

  it('łączenie różnych stopni nie podnosi stopnia', () => {
    const a = createGem('green', 3);
    const b = createGem('green', 2);
    expect(combine(a, b).grade).toBe(3);
  });

  it('mieszanie kolorów zachowuje oba efekty', () => {
    const mixed = combine(createGem('yellow'), createGem('orange'));
    expect(mixed.colors.sort()).toEqual(['orange', 'yellow']);
    expect(mixed.stats.critChance).toBeGreaterThan(0);
    expect(mixed.stats.leech).toBeGreaterThan(0);
  });

  it('receptura (2o+o) daje więcej leech na g1 niż czyste ulepszanie (jak w gemforce)', () => {
    const o = createGem('orange');
    const o2 = combine(o, o);
    const o3 = combine(o2, o); // 3 x g1
    const o4 = combine(o2, o2); // 4 x g1
    // Wzrost na jeden zużyty g1 jest lepszy przy 2o+o – w tym tkwi sens kalkulatora.
    const perG1 = (g: typeof o) => Math.log(g.stats.leech) / Math.log(g.value);
    expect(perG1(o3)).toBeGreaterThan(perG1(o4));
  });
});
