/**
 * Pętla ze stałym krokiem symulacji, niezależna od FPS.
 * Przyspieszenie = więcej kroków na klatkę (wynik symulacji jest identyczny przy każdej prędkości).
 */
export class FixedLoop {
  speed = 1;
  private acc = 0;

  constructor(
    private readonly step: (dt: number) => void,
    readonly dt = 1 / 60,
    /** Limit kroków na klatkę – chroni przed „spiralą śmierci", gdy komputer nie nadąża. */
    private readonly maxSteps = 60,
  ) {}

  /** Wołane co klatkę z czasem rzeczywistym w sekundach. Zwraca liczbę wykonanych kroków. */
  advance(realDt: number): number {
    // Po powrocie z nieaktywnej karty realDt bywa ogromne – przycinamy.
    this.acc += Math.min(realDt, 0.25) * this.speed;
    let n = 0;
    while (this.acc >= this.dt && n < this.maxSteps) {
      this.step(this.dt);
      this.acc -= this.dt;
      n++;
    }
    if (n === this.maxSteps) this.acc = 0;
    return n;
  }
}
