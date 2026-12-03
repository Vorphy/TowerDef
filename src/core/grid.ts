import type { Enemies } from './enemies';

/**
 * Siatka przestrzenna wrogów (przebudowywana co krok, sortowanie przez zliczanie – O(n)).
 * Zapytania „kto jest w promieniu R od (x, y)" sprawdzają tylko kubełki w zasięgu.
 *
 * Uwaga: indeksy wrogów są ważne do pierwszego usunięcia w danym kroku. Kod pytający
 * zawsze sprawdza `i < count` i liczy odległość z aktualnych pozycji, więc po usunięciach
 * wynik może być tylko lekko niepełny (do następnej przebudowy), nigdy błędny.
 */
export class SpatialGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly start: Int32Array;
  private items: Int32Array;
  private readonly cellOf: Int32Array;
  private readonly cursor: Int32Array;

  constructor(readonly width: number, readonly height: number, readonly cell: number, capacity: number) {
    this.cols = Math.max(1, Math.ceil(width / cell));
    this.rows = Math.max(1, Math.ceil(height / cell));
    this.start = new Int32Array(this.cols * this.rows + 1);
    this.items = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
    this.cursor = new Int32Array(this.start.length);
  }

  rebuild(e: Enemies) {
    const n = e.count;
    if (this.items.length < n) this.items = new Int32Array(n * 2);
    const start = this.start;
    start.fill(0);
    // Wersja inline cellIndex – to najgorętsza pętla przebudowy.
    const inv = 1 / this.cell;
    const cols = this.cols;
    const maxC = cols - 1;
    const maxR = this.rows - 1;
    const xs = e.x;
    const ys = e.y;
    const cellOf = this.cellOf;
    for (let i = 0; i < n; i++) {
      let c = (xs[i] * inv) | 0;
      let r = (ys[i] * inv) | 0;
      if (c < 0) c = 0; else if (c > maxC) c = maxC;
      if (r < 0) r = 0; else if (r > maxR) r = maxR;
      const ci = r * cols + c;
      cellOf[i] = ci;
      start[ci + 1]++;
    }
    for (let k = 1; k < start.length; k++) start[k] += start[k - 1];
    // Wypełnianie: używamy kopii początków jako kursorów.
    const cursor = this.cursor;
    cursor.set(start);
    for (let i = 0; i < n; i++) this.items[cursor[this.cellOf[i]]++] = i;
  }

  /**
   * Woła `visit(i, d2)` dla każdego wroga w promieniu `range`. `visit` zwraca false, żeby przerwać.
   */
  query(e: Enemies, x: number, y: number, range: number, visit: (i: number, d2: number) => boolean | void) {
    const r2 = range * range;
    const c0 = Math.max(0, Math.floor((x - range) / this.cell));
    const c1 = Math.min(this.cols - 1, Math.floor((x + range) / this.cell));
    const r0 = Math.max(0, Math.floor((y - range) / this.cell));
    const r1 = Math.min(this.rows - 1, Math.floor((y + range) / this.cell));
    const n = e.count;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const ci = r * this.cols + c;
        for (let k = this.start[ci], end = this.start[ci + 1]; k < end; k++) {
          const i = this.items[k];
          if (i >= n) continue;
          const dx = e.x[i] - x;
          const dy = e.y[i] - y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= r2 && visit(i, d2) === false) return;
        }
      }
    }
  }
}
