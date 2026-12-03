/**
 * Klejnoty i ich łączenie.
 *
 * Wzór łączenia (dla każdej cechy osobno):
 *   wynik = c1 * max(a, b) + c2 * min(a, b)
 * gdzie (c1, c2) zależą od cechy i od różnicy stopni łączonych klejnotów:
 *   EQ – ten sam stopień     → stopień wyniku = g + 1
 *   D1 – różnica 1 stopnia   → stopień wyniku = większy
 *   GN – różnica ≥ 2 stopni  → stopień wyniku = większy
 *
 * Współczynniki pochodzą z projektu gemforce (MIT), include/gem_stats.h.
 * Trzymamy je w jednej tabeli, żeby łatwo było je później stroić pod własny balans.
 *
 * Moduł jest czysty (bez zależności od renderera) – używa go zarówno gra,
 * jak i kalkulator klejnotów.
 */

/** Cechy, które mają wszystkie klejnoty. */
export const BASE_STATS = ['damageMin', 'damageMax', 'range', 'fireRate'] as const;

/** Efekty specjalne – po jednym na kolor. */
export const SPECIAL_STATS = [
  'critChance',
  'critMult',
  'poison',
  'slow',
  'chain',
  'leech',
  'armorTear',
  'bloodbound',
] as const;

export type BaseStat = (typeof BASE_STATS)[number];
export type SpecialStat = (typeof SPECIAL_STATS)[number];
export type Stat = BaseStat | SpecialStat;

type Pair = readonly [c1: number, c2: number];
interface Coeffs { EQ: Pair; D1: Pair; GN: Pair }

export const COMBINE: Record<Stat, Coeffs> = {
  damageMin:  { EQ: [0.83, 0.71],  D1: [0.82, 0.70], GN: [0.81, 0.69] },
  damageMax:  { EQ: [0.87, 0.71],  D1: [0.86, 0.70], GN: [0.85, 0.69] },
  range:      { EQ: [0.694, 0.388], D1: [0.80, 0.25], GN: [0.92, 0.09] },
  fireRate:   { EQ: [0.74, 0.44],  D1: [0.80, 0.25], GN: [0.92, 0.09] },
  critChance: { EQ: [0.81, 0.35],  D1: [0.80, 0.28], GN: [0.79, 0.26] },
  critMult:   { EQ: [0.88, 0.50],  D1: [0.88, 0.44], GN: [0.88, 0.44] },
  poison:     { EQ: [0.96, 0.85],  D1: [0.97, 0.62], GN: [0.98, 0.42] },
  slow:       { EQ: [0.81, 0.35],  D1: [0.80, 0.28], GN: [0.79, 0.26] },
  chain:      { EQ: [0.88, 0.50],  D1: [0.90, 0.47], GN: [0.92, 0.44] },
  leech:      { EQ: [0.88, 0.50],  D1: [0.89, 0.44], GN: [0.90, 0.38] },
  armorTear:  { EQ: [0.94, 0.69],  D1: [0.95, 0.57], GN: [0.96, 0.45] },
  bloodbound: { EQ: [0.78, 0.31],  D1: [0.79, 0.29], GN: [0.80, 0.27] },
};

/** Kolory klejnotów. Nazwy robocze – zmienimy je przy wyborze klimatu gry. */
export const COLORS = ['yellow', 'green', 'blue', 'red', 'orange', 'purple', 'black'] as const;
export type Color = (typeof COLORS)[number];

/** Które efekty specjalne niesie dany kolor. */
export const COLOR_SPECIALS: Record<Color, readonly SpecialStat[]> = {
  yellow: ['critChance', 'critMult'],
  green: ['poison'],
  blue: ['slow'],
  red: ['chain'],
  orange: ['leech'],
  purple: ['armorTear'],
  black: ['bloodbound'],
};

/**
 * Względna siła obrażeń koloru (z gem_stats.h, „relative to Crit").
 * Mnożnik bazowych obrażeń klejnotu stopnia 1.
 */
export const COLOR_DAMAGE_FACTOR: Record<Color, number> = {
  yellow: 11 / 11,
  green: 10 / 11,
  blue: 12 / 11,
  red: 10 / 11,
  orange: 8 / 11,
  purple: 11 / 11,
  black: 13 / 11,
};

export type Stats = Record<Stat, number>;

export interface Gem {
  grade: number;
  /** Kolory obecne w klejnocie (po zmieszaniu może być kilka). */
  colors: Color[];
  stats: Stats;
  /** Liczba klejnotów stopnia 1 użytych do zrobienia tego klejnotu (= koszt w „g1"). */
  value: number;
  /** Zabójstwa tym klejnotem – wzmacniają efekt bloodbound. Sumują się przy łączeniu. */
  kills: number;
}

export function emptyStats(): Stats {
  const s = {} as Stats;
  for (const k of [...BASE_STATS, ...SPECIAL_STATS]) s[k] = 0;
  return s;
}

/**
 * Wartości startowe klejnotu stopnia 1 – NASZE, robocze.
 * gemforce nie zawiera bazowych statystyk (tylko współczynniki), więc je dobieramy sami
 * i stroimy w trakcie testów rozgrywki.
 */
const G1_BASE: Record<BaseStat, number> = {
  damageMin: 8,
  damageMax: 14,
  /** px (kratka = 32 px) */
  range: 96,
  /** strzały na sekundę */
  fireRate: 1.5,
};

const G1_SPECIAL: Record<SpecialStat, number> = {
  critChance: 0.05,
  critMult: 1.0,
  poison: 6,
  slow: 0.15,
  chain: 0.2,
  leech: 1,
  armorTear: 1,
  bloodbound: 0.1,
};

export function createGem(color: Color, grade = 1): Gem {
  const stats = emptyStats();
  const f = COLOR_DAMAGE_FACTOR[color];
  stats.damageMin = G1_BASE.damageMin * f;
  stats.damageMax = G1_BASE.damageMax * f;
  stats.range = G1_BASE.range;
  stats.fireRate = G1_BASE.fireRate;
  for (const s of COLOR_SPECIALS[color]) stats[s] = G1_SPECIAL[s];

  let gem: Gem = { grade: 1, colors: [color], stats, value: 1, kills: 0 };
  // Wyższy stopień „z ręki" = standardowe ulepszanie (łączenie dwóch identycznych).
  while (gem.grade < grade) gem = combine(gem, gem);
  return gem;
}

export function combineKind(g1: number, g2: number): keyof Coeffs {
  const d = Math.abs(g1 - g2);
  return d === 0 ? 'EQ' : d === 1 ? 'D1' : 'GN';
}

export function combine(a: Gem, b: Gem): Gem {
  const kind = combineKind(a.grade, b.grade);
  const stats = emptyStats();
  for (const key of Object.keys(COMBINE) as Stat[]) {
    const x = a.stats[key];
    const y = b.stats[key];
    const [c1, c2] = COMBINE[key][kind];
    stats[key] = c1 * Math.max(x, y) + c2 * Math.min(x, y);
  }
  const colors = [...new Set([...a.colors, ...b.colors])];
  return {
    grade: kind === 'EQ' ? a.grade + 1 : Math.max(a.grade, b.grade),
    colors,
    stats,
    value: a.value + b.value,
    kills: a.kills + b.kills,
  };
}

/** Mnożnik obrażeń z bloodbound: rośnie z pierwiastkiem z liczby zabójstw klejnotu. */
export function bloodboundMult(g: Gem): number {
  return 1 + g.stats.bloodbound * Math.sqrt(g.kills);
}

/** Średnie obrażenia na sekundę (bez trucizny i łańcucha) – do porównań. */
export function dps(g: Gem): number {
  const avg = (g.stats.damageMin + g.stats.damageMax) / 2;
  const crit = 1 + Math.min(1, g.stats.critChance) * g.stats.critMult;
  return avg * crit * bloodboundMult(g) * g.stats.fireRate;
}
