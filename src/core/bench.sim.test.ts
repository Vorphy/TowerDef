/**
 * Benchmark symulacji (bez renderera). Uruchamiany przez `npm run bench`, w `npm test` pomijany.
 * Scena: N wrogów rozłożonych wzdłuż ścieżki (dużo HP, nie giną) + wieże z wysokimi klejnotami.
 */
import { describe, it } from 'vitest';
import { benchScene } from './benchScene';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

describe.runIf(env.npm_lifecycle_event === 'bench')('benchmark', () => {
  for (const [n, t, gr] of [[1000, 20, 8], [10000, 40, 10], [20000, 60, 12], [10000, 150, 20], [20000, 150, 25]]) {
    it(`${n} wrogów, ${t} wież g${gr}`, () => {
      const g = benchScene(n, t, gr);
      for (let k = 0; k < 120; k++) g.tick(1 / 60); // rozgrzewka
      const steps = 300;
      const t0 = performance.now();
      for (let k = 0; k < steps; k++) g.tick(1 / 60);
      const ms = (performance.now() - t0) / steps;
      console.log(`${n} wrogów, ${t} wież g${gr}: ${ms.toFixed(2)} ms/krok, pocisków ${g.projectiles.count}, x9 = ${(ms * 9).toFixed(1)} ms/klatkę`);
    }, 120_000);
  }
});
