/**
 * Fale wrogów. Definicja jest w danych (JSON), a siła kolejnych fal rośnie wykładniczo,
 * więc da się grać „bez końca".
 */

export interface EnemyType {
  name: string;
  /** Mnożniki względem bazy fali. */
  hp: number;
  speed: number;
  armor: number;
  count: number;
  reward: number;
  /** Kolor i rozmiar – tylko dla renderera. */
  color: string;
  size: number;
}

export interface WavesDef {
  /** Liczba fal do wygrania mapy. */
  total: number;
  /** Czas do pierwszej fali i między falami (s). */
  firstDelay: number;
  interval: number;
  /** Odstęp między wrogami w fali (s). */
  spawnGap: number;
  base: { hp: number; speed: number; armor: number; count: number; reward: number };
  /** Wzrost HP / pancerza / nagrody z każdą falą (mnożnik wykładniczy). */
  growth: { hp: number; armor: number; reward: number };
  /** Bonus many za wezwanie fali wcześniej: za każdą zaoszczędzoną sekundę. */
  earlyBonusPerSecond: number;
  types: EnemyType[];
  /** Kolejność typów fal (indeksy w `types`), powtarzana cyklicznie. */
  pattern: number[];
}

export interface WaveSpec {
  index: number;
  type: number;
  count: number;
  hp: number;
  speed: number;
  armor: number;
  reward: number;
}

export function waveSpec(def: WavesDef, index: number): WaveSpec {
  const type = def.pattern[index % def.pattern.length];
  const t = def.types[type];
  return {
    index,
    type,
    count: Math.max(1, Math.round(def.base.count * t.count)),
    hp: def.base.hp * t.hp * Math.pow(def.growth.hp, index),
    speed: def.base.speed * t.speed,
    armor: def.base.armor * t.armor * Math.pow(def.growth.armor, index),
    reward: def.base.reward * t.reward * Math.pow(def.growth.reward, index),
  };
}

interface ActiveSpawn {
  spec: WaveSpec;
  left: number;
  timer: number;
}

/** Steruje odliczaniem do fal i wypuszczaniem wrogów. */
export class WaveManager {
  /** Ile fal już wystartowało. */
  started = 0;
  /** Sekundy do następnej fali. */
  timer: number;
  private active: ActiveSpawn[] = [];

  constructor(readonly def: WavesDef) {
    this.timer = def.firstDelay;
  }

  get allStarted() {
    return this.started >= this.def.total;
  }

  /** Czy wszystkie fale skończyły wypuszczać wrogów. */
  get allSpawned() {
    return this.allStarted && this.active.length === 0;
  }

  next(): WaveSpec | null {
    return this.allStarted ? null : waveSpec(this.def, this.started);
  }

  /** Startuje kolejną falę teraz. Zwraca bonus many za pośpiech. */
  callEarly(): number {
    if (this.allStarted) return 0;
    const bonus = Math.max(0, this.timer) * this.def.earlyBonusPerSecond * (1 + this.started * 0.1);
    this.startWave();
    return bonus;
  }

  private startWave() {
    const spec = waveSpec(this.def, this.started);
    this.active.push({ spec, left: spec.count, timer: 0 });
    this.started++;
    this.timer = this.def.interval;
  }

  update(dt: number, spawn: (spec: WaveSpec) => void) {
    if (!this.allStarted) {
      this.timer -= dt;
      if (this.timer <= 0) this.startWave();
    }
    for (let k = this.active.length - 1; k >= 0; k--) {
      const a = this.active[k];
      a.timer -= dt;
      while (a.timer <= 0 && a.left > 0) {
        spawn(a.spec);
        a.left--;
        a.timer += this.def.spawnGap;
      }
      if (a.left === 0) this.active.splice(k, 1);
    }
  }
}
