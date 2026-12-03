import { Application, Graphics, Text } from 'pixi.js';
import { combine, createGem, dps } from './core/gems';

// Etap 0: szkielet – sprawdza, że renderer, build i deploy działają.
// Prawdziwa pętla gry powstaje w etapie 1 (patrz docs/PLAN.md).

const TILE = 32;
const COLS = 30;
const ROWS = 20;

async function boot() {
  const app = new Application();
  await app.init({
    width: COLS * TILE,
    height: ROWS * TILE,
    background: '#0b0d12',
    antialias: true,
  });
  document.body.appendChild(app.canvas);

  const grid = new Graphics();
  for (let x = 0; x <= COLS; x++) grid.moveTo(x * TILE, 0).lineTo(x * TILE, ROWS * TILE);
  for (let y = 0; y <= ROWS; y++) grid.moveTo(0, y * TILE).lineTo(COLS * TILE, y * TILE);
  grid.stroke({ color: 0x1c2230, width: 1 });
  app.stage.addChild(grid);

  const g1 = createGem('red');
  const g2 = combine(g1, g1);
  const info = new Text({
    text: `TowerDef — szkielet działa\nczerwony g1 DPS ${dps(g1).toFixed(1)} → g2 DPS ${dps(g2).toFixed(1)}`,
    style: { fill: 0xcfd6e4, fontSize: 18, fontFamily: 'monospace' },
  });
  info.position.set(TILE, TILE);
  app.stage.addChild(info);
}

boot();
