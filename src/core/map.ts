/** Mapa na siatce + ścieżka wrogów jako łamana w pikselach. */

export const TILE = 32;

export interface MapDef {
  name: string;
  cols: number;
  rows: number;
  /** Punkty zwrotne ścieżki w kratkach [kolumna, wiersz]; pierwszy = wejście, ostatni = rdzeń. */
  path: [number, number][];
}

export class PathMap {
  readonly cols: number;
  readonly rows: number;
  readonly name: string;
  /** Wierzchołki łamanej w pikselach (środki kratek). */
  readonly px: Float64Array;
  readonly py: Float64Array;
  /** Długość łamanej od startu do wierzchołka i. */
  readonly cum: Float64Array;
  readonly length: number;
  /** Kratki należące do ścieżki (do blokowania budowy). */
  readonly pathTiles: Uint8Array;

  constructor(def: MapDef) {
    if (def.path.length < 2) throw new Error(`Mapa ${def.name}: ścieżka musi mieć ≥ 2 punkty`);
    this.name = def.name;
    this.cols = def.cols;
    this.rows = def.rows;
    const n = def.path.length;
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.cum = new Float64Array(n);
    this.pathTiles = new Uint8Array(def.cols * def.rows);

    for (let i = 0; i < n; i++) {
      const [c, r] = def.path[i];
      this.px[i] = (c + 0.5) * TILE;
      this.py[i] = (r + 0.5) * TILE;
      if (i > 0) {
        const [pc, pr] = def.path[i - 1];
        if (pc !== c && pr !== r) throw new Error(`Mapa ${def.name}: odcinek ${i} nie jest poziomy ani pionowy`);
        this.cum[i] = this.cum[i - 1] + Math.hypot(this.px[i] - this.px[i - 1], this.py[i] - this.py[i - 1]);
        // Zaznacz kratki odcinka.
        const dc = Math.sign(c - pc);
        const dr = Math.sign(r - pr);
        for (let cc = pc, rr = pr; ; cc += dc, rr += dr) {
          this.markTile(cc, rr);
          if (cc === c && rr === r) break;
        }
      }
    }
    this.length = this.cum[n - 1];
  }

  private markTile(c: number, r: number) {
    if (c >= 0 && r >= 0 && c < this.cols && r < this.rows) this.pathTiles[r * this.cols + c] = 1;
  }

  isPath(c: number, r: number): boolean {
    return this.pathTiles[r * this.cols + c] === 1;
  }

  /**
   * Pozycja na ścieżce dla dystansu `d`. `seg` to podpowiedź (ostatni znany odcinek),
   * dzięki czemu przesuwanie wroga to O(1) zamiast wyszukiwania.
   * Zwraca nowy indeks odcinka; współrzędne zapisuje do `out`.
   */
  locate(d: number, seg: number, out: { x: number; y: number }): number {
    const last = this.cum.length - 1;
    if (seg < 0) seg = 0;
    while (seg < last - 1 && d > this.cum[seg + 1]) seg++;
    while (seg > 0 && d < this.cum[seg]) seg--;
    const segLen = this.cum[seg + 1] - this.cum[seg];
    const t = segLen > 0 ? Math.min(1, Math.max(0, (d - this.cum[seg]) / segLen)) : 0;
    out.x = this.px[seg] + (this.px[seg + 1] - this.px[seg]) * t;
    out.y = this.py[seg] + (this.py[seg + 1] - this.py[seg]) * t;
    return seg;
  }
}
