import { Application } from 'pixi.js';
import { Game, type GameConfig } from './core/game';
import { FixedLoop } from './core/loop';
import { TILE, type MapDef } from './core/map';
import type { WavesDef } from './core/waves';
import gameCfg from './data/game.json';
import map1 from './data/map1.json';
import wavesDef from './data/waves.json';
import { Hud } from './render/hud';
import { GameView } from './render/view';
import './style.css';

const mapDef = map1 as MapDef;
const waves = wavesDef as WavesDef;
const cfg = gameCfg as GameConfig;

async function boot() {
  const app = new Application();
  await app.init({
    width: mapDef.cols * TILE,
    height: mapDef.rows * TILE,
    background: '#0b0d12',
    antialias: true,
  });
  document.getElementById('board')!.appendChild(app.canvas);

  let game: Game;
  let loop: FixedLoop;
  let view: GameView;
  let hud: Hud;

  const start = () => {
    hud?.destroy();
    view?.root.destroy({ children: true });
    game = new Game(mapDef, waves, cfg);
    loop = new FixedLoop((dt) => game.tick(dt));
    view = new GameView(app, game, waves.types);
    hud = new Hud(game, loop, start);

    // ?stress=N – rozstawia N wrogów wzdłuż ścieżki (test wydajności / podgląd).
    const stress = Number(new URLSearchParams(location.search).get('stress') ?? 0);
    if (stress > 0) game.mana = 1e300;
    for (let k = 0; k < stress; k++) {
      const type = k % waves.types.length;
      const i = game.enemies.spawn(type, 1e6, 0, 30 + (k % 7) * 5, 0, ((k * 7919) % 17) - 8);
      if (i < 0) break;
      game.enemies.dist[i] = (k / stress) * game.map.length;
    }
  };
  start();

  // DEBUG (etap 1, zanim są wieże): klik na planszy zadaje obrażenia obszarowe.
  app.canvas.addEventListener('pointerdown', (ev) => {
    const rect = app.canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * app.canvas.width / app.renderer.resolution;
    const y = ((ev.clientY - rect.top) / rect.height) * app.canvas.height / app.renderer.resolution;
    const e = game.enemies;
    const r2 = (TILE * 2) ** 2;
    for (let i = e.count - 1; i >= 0; i--) {
      if ((e.x[i] - x) ** 2 + (e.y[i] - y) ** 2 <= r2) game.damage(i, 15 * (1 + game.waves.started));
    }
  });

  app.ticker.add((t) => {
    const realDt = t.deltaMS / 1000;
    loop.advance(realDt);
    view.render();
    hud.update(realDt);
  });
}

boot();
