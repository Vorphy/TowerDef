import { Application } from 'pixi.js';
import { benchScene } from './core/benchScene';
import { Game, type GameConfig } from './core/game';
import { FixedLoop } from './core/loop';
import { TILE, type MapDef } from './core/map';
import type { WavesDef } from './core/waves';
import type { COLORS } from './core/gems';
import gameCfg from './data/game.json';
import map1 from './data/map1.json';
import wavesDef from './data/waves.json';
import { Controls } from './render/controls';
import { Help } from './render/help';
import { Hud } from './render/hud';
import { KeyBindings } from './render/keys';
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
  let controls: Controls;
  let keys: KeyBindings;
  let help: Help;
  const params = new URLSearchParams(location.search);

  const start = () => {
    help?.destroy();
    controls?.destroy();
    hud?.destroy();
    keys?.destroy();
    view?.root.destroy({ children: true });
    // ?bench=N[&towers=T&grade=G] – scena wydajności (domyślnie 10 000 wrogów, 150 wież g20).
    game = params.has('bench')
      ? benchScene(Number(params.get('bench')) || 10000, Number(params.get('towers')) || 150, Number(params.get('grade')) || 20)
      : new Game(mapDef, waves, cfg);
    loop = new FixedLoop((dt) => game.tick(dt));
    keys = new KeyBindings();
    hud = new Hud(game, loop, keys, start, () => help.toggle());
    controls = new Controls(app, game, keys);
    help = new Help(keys, () => hud.pause(), !params.has('demo') && !params.has('stress') && !params.has('bench'));
    keys.on('help', () => help.toggle());
    view = new GameView(app, game, waves.types, controls.ui);

    // ?stress=N – rozstawia N wrogów wzdłuż ścieżki (test wydajności / podgląd).
    const stress = Number(params.get('stress') ?? 0);
    if (stress > 0) game.mana = 1e300;

    // ?demo – kilka gotowych wież z klejnotami (podgląd / testy).
    if (params.has('demo')) {
      game.mana += 1e6;
      const spots: [number, number, (typeof COLORS)[number], number][] = [
        [7, 4, 'yellow', 6], [11, 14, 'red', 5], [17, 5, 'green', 4], [7, 14, 'blue', 4], [23, 10, 'purple', 7],
      ];
      for (const [c, r, color, grade] of spots) {
        game.buildTower(c, r);
        const loc = { kind: 'tower', i: game.towerIndexAt(c, r) } as const;
        game.createGem(color, loc);
        for (let k = 1; k < grade; k++) game.upgradeGem(loc);
      }
      controls.ui.selected = game.towerAtTile(7, 4);
      for (const c of ['yellow', 'orange', 'green', 'red'] as const) game.createGem(c);
      game.moveGem({ kind: 'slot', i: 1 }, { kind: 'slot', i: 0 });
    }
    for (let k = 0; k < stress; k++) {
      const type = k % waves.types.length;
      const i = game.enemies.spawn(type, 1e6, 0, 30 + (k % 7) * 5, 0, ((k * 7919) % 17) - 8);
      if (i < 0) break;
      game.enemies.dist[i] = (k / stress) * game.map.length;
    }
  };
  start();

  // ?debug – dodatkowo klik z Shiftem zadaje obrażenia obszarowe (testy bez wież).
  if (params.has('debug')) {
    app.canvas.addEventListener('pointerdown', (ev) => {
      if (!ev.shiftKey) return;
      const rect = app.canvas.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / rect.width) * app.screen.width;
      const y = ((ev.clientY - rect.top) / rect.height) * app.screen.height;
      const e = game.enemies;
      const r2 = (TILE * 2) ** 2;
      for (let i = e.count - 1; i >= 0; i--) {
        if ((e.x[i] - x) ** 2 + (e.y[i] - y) ** 2 <= r2) game.damage(i, 15 * (1 + game.waves.started));
      }
    });
  }

  app.ticker.add((t) => {
    const realDt = t.deltaMS / 1000;
    const t0 = performance.now();
    loop.advance(realDt);
    const t1 = performance.now();
    view.render(realDt);
    hud.perf(t1 - t0, performance.now() - t1);
    hud.update(realDt);
    controls.update(realDt);
  });
}

boot();
