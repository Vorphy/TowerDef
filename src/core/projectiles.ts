/**
 * Pociski w układzie SoA. Każdy leci do celu (wroga o danym id), a obrażenia są wylosowane
 * w chwili strzału. Jeśli cel zginie po drodze, pocisk doleci do ostatniej znanej pozycji i zniknie.
 */
export class Projectiles {
  readonly capacity: number;
  count = 0;
  readonly x: Float32Array;
  readonly y: Float32Array;
  /** Ostatnio znana pozycja celu. */
  readonly tx: Float32Array;
  readonly ty: Float32Array;
  readonly targetId: Int32Array;
  /** Ostatnio znany indeks celu (podpowiedź, indeksy wrogów się przesuwają). */
  readonly targetIdx: Int32Array;
  readonly damage: Float64Array;
  /** Indeks koloru – tylko dla renderera. */
  readonly color: Uint8Array;
  readonly crit: Uint8Array;
  /** Indeks wieży, która wystrzeliła (do statystyk). */
  readonly source: Int32Array;
  /** Ile zwykłych strzałów reprezentuje ten pocisk (łączenie przy dużej szybkostrzelności). */
  readonly mult: Float32Array;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.tx = new Float32Array(capacity);
    this.ty = new Float32Array(capacity);
    this.targetId = new Int32Array(capacity);
    this.targetIdx = new Int32Array(capacity);
    this.damage = new Float64Array(capacity);
    this.color = new Uint8Array(capacity);
    this.crit = new Uint8Array(capacity);
    this.source = new Int32Array(capacity);
    this.mult = new Float32Array(capacity);
  }

  spawn(x: number, y: number, targetId: number, targetIdx: number, tx: number, ty: number, damage: number, color: number, crit: boolean, source: number, mult = 1): number {
    if (this.count >= this.capacity) return -1;
    const i = this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.tx[i] = tx;
    this.ty[i] = ty;
    this.targetId[i] = targetId;
    this.targetIdx[i] = targetIdx;
    this.damage[i] = damage;
    this.color[i] = color;
    this.crit[i] = crit ? 1 : 0;
    this.source[i] = source;
    this.mult[i] = mult;
    return i;
  }

  remove(i: number) {
    const last = --this.count;
    if (i === last) return;
    this.x[i] = this.x[last];
    this.y[i] = this.y[last];
    this.tx[i] = this.tx[last];
    this.ty[i] = this.ty[last];
    this.targetId[i] = this.targetId[last];
    this.targetIdx[i] = this.targetIdx[last];
    this.damage[i] = this.damage[last];
    this.color[i] = this.color[last];
    this.crit[i] = this.crit[last];
    this.source[i] = this.source[last];
    this.mult[i] = this.mult[last];
  }
}
