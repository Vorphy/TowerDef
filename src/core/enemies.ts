import type { PathMap } from './map';

/**
 * Wrogowie w układzie SoA (struktura tablic).
 * Żywi zawsze zajmują indeksy 0..count-1; usunięcie = przeniesienie ostatniego na zwolnione miejsce.
 * Indeks wroga może się więc zmienić – trwałym identyfikatorem jest `id`.
 */
export class Enemies {
  readonly capacity: number;
  count = 0;
  private nextId = 1;

  readonly id: Int32Array;
  readonly kind: Uint8Array;
  readonly hp: Float64Array;
  readonly maxHp: Float64Array;
  readonly armor: Float64Array;
  /** Prędkość bazowa w px/s. */
  readonly speed: Float32Array;
  /** Mnożnik prędkości (spowolnienia) – 1 = normalnie. */
  readonly speedMul: Float32Array;
  /** Dystans przebyty po ścieżce w px. */
  readonly dist: Float64Array;
  readonly seg: Int32Array;
  /** Przesunięcie w poprzek ścieżki (tylko wizualne), px. */
  readonly lane: Float32Array;
  readonly reward: Float64Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  /** Statusy: trucizna (obrażenia/s, pozostały czas, wieża-źródło) i spowolnienie (ułamek, czas). */
  readonly poisonDps: Float64Array;
  readonly poisonTime: Float32Array;
  readonly poisonSrc: Int32Array;
  readonly slowAmt: Float32Array;
  readonly slowTime: Float32Array;

  private readonly tmp = { x: 0, y: 0 };
  /** id → aktualny indeks (indeksy zmieniają się przy usuwaniu). */
  private readonly index = new Map<number, number>();

  /** Indeks wroga o danym id albo -1, jeśli już nie żyje. `hint` = ostatnio znany indeks (szybka ścieżka). */
  indexOf(id: number, hint = -1): number {
    if (hint >= 0 && hint < this.count && this.id[hint] === id) return hint;
    return this.index.get(id) ?? -1;
  }

  constructor(capacity: number) {
    this.capacity = capacity;
    this.id = new Int32Array(capacity);
    this.kind = new Uint8Array(capacity);
    this.hp = new Float64Array(capacity);
    this.maxHp = new Float64Array(capacity);
    this.armor = new Float64Array(capacity);
    this.speed = new Float32Array(capacity);
    this.speedMul = new Float32Array(capacity);
    this.dist = new Float64Array(capacity);
    this.seg = new Int32Array(capacity);
    this.lane = new Float32Array(capacity);
    this.reward = new Float64Array(capacity);
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.poisonDps = new Float64Array(capacity);
    this.poisonTime = new Float32Array(capacity);
    this.poisonSrc = new Int32Array(capacity);
    this.slowAmt = new Float32Array(capacity);
    this.slowTime = new Float32Array(capacity);
  }

  /** Zwraca indeks nowego wroga albo -1, gdy brak miejsca. */
  spawn(kind: number, hp: number, armor: number, speed: number, reward: number, lane: number): number {
    if (this.count >= this.capacity) return -1;
    const i = this.count++;
    this.id[i] = this.nextId++;
    this.kind[i] = kind;
    this.hp[i] = hp;
    this.maxHp[i] = hp;
    this.armor[i] = armor;
    this.speed[i] = speed;
    this.speedMul[i] = 1;
    this.dist[i] = 0;
    this.seg[i] = 0;
    this.lane[i] = lane;
    this.reward[i] = reward;
    this.poisonDps[i] = 0;
    this.poisonTime[i] = 0;
    this.poisonSrc[i] = -1;
    this.slowAmt[i] = 0;
    this.slowTime[i] = 0;
    this.index.set(this.id[i], i);
    return i;
  }

  remove(i: number) {
    const last = --this.count;
    this.index.delete(this.id[i]);
    if (i !== last) {
      this.id[i] = this.id[last];
      this.index.set(this.id[i], i);
      this.kind[i] = this.kind[last];
      this.hp[i] = this.hp[last];
      this.maxHp[i] = this.maxHp[last];
      this.armor[i] = this.armor[last];
      this.speed[i] = this.speed[last];
      this.speedMul[i] = this.speedMul[last];
      this.dist[i] = this.dist[last];
      this.seg[i] = this.seg[last];
      this.lane[i] = this.lane[last];
      this.reward[i] = this.reward[last];
      this.x[i] = this.x[last];
      this.y[i] = this.y[last];
      this.poisonDps[i] = this.poisonDps[last];
      this.poisonTime[i] = this.poisonTime[last];
      this.poisonSrc[i] = this.poisonSrc[last];
      this.slowAmt[i] = this.slowAmt[last];
      this.slowTime[i] = this.slowTime[last];
    }
  }

  /**
   * Przesuwa wszystkich wrogów. Dla każdego, który dotarł do końca ścieżki, woła `onReachEnd(i)`.
   * Callback decyduje, co dalej (np. cofnięcie na start) – nie wolno w nim usuwać wrogów.
   */
  move(map: PathMap, dt: number, onReachEnd: (i: number) => void) {
    const t = this.tmp;
    for (let i = 0; i < this.count; i++) {
      let d = this.dist[i] + this.speed[i] * this.speedMul[i] * dt;
      if (d >= map.length) {
        this.dist[i] = map.length;
        onReachEnd(i);
        d = this.dist[i];
      }
      this.dist[i] = d;
      this.seg[i] = map.locate(d, this.seg[i], t);
      this.x[i] = t.x;
      this.y[i] = t.y;
    }
  }
}
