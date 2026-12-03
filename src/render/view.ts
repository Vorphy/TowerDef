import { Application, Container, Graphics, Particle, ParticleContainer, Texture } from 'pixi.js';
import type { Game } from '../core/game';
import { COLORS } from '../core/gems';
import { TILE } from '../core/map';
import type { Tower } from '../core/towers';
import type { EnemyType } from '../core/waves';
import { GEM_HEX } from './colors';

/** Stan interfejsu potrzebny rendererowi (podgląd budowy, zaznaczenie). */
export interface UiState {
  mode: { kind: 'none' } | { kind: 'tower' };
  hoverC: number;
  hoverR: number;
  selected: Tower | null;
}

/**
 * Rysowanie stanu gry. Najprostsza grafika: kratki, ścieżka, kółka, kwadraty.
 * Wrogowie i pociski idą przez ParticleContainer – jeden draw call niezależnie od liczby.
 */
export class GameView {
  readonly root = new Container();
  private readonly towerLayer = new Graphics();
  private readonly overlay = new Graphics();
  private readonly enemyLayer: ParticleContainer<Particle>;
  private readonly shotLayer: ParticleContainer<Particle>;
  private readonly enemyPool: Particle[] = [];
  private readonly shotPool: Particle[] = [];
  private readonly enemyTints: number[];
  private readonly enemySizes: number[];
  private readonly shotTints = COLORS.map((c) => GEM_HEX[c]);
  private readonly circle: Texture;
  private drawnTowersVersion = -1;
  private readonly fxLayer = new Graphics();
  /** Aktywne błyski łańcucha: [x1, y1, x2, y2, kolor, pozostały czas]. */
  private fx: number[][] = [];

  constructor(app: Application, private readonly game: Game, types: EnemyType[], private readonly ui: UiState) {
    this.enemyTints = types.map((t) => parseInt(t.color.slice(1), 16));
    this.enemySizes = types.map((t) => t.size);

    // Biała tekstura kółka – kolor nadajemy przez tint.
    const g = new Graphics().circle(32, 32, 32).fill(0xffffff);
    this.circle = app.renderer.generateTexture(g);
    g.destroy();

    const dyn = { position: true, color: true, vertex: true };
    this.enemyLayer = new ParticleContainer<Particle>({ dynamicProperties: dyn });
    this.shotLayer = new ParticleContainer<Particle>({ dynamicProperties: dyn });

    this.root.addChild(this.drawMap(), this.towerLayer, this.enemyLayer, this.shotLayer, this.fxLayer, this.overlay);
    app.stage.addChild(this.root);
  }

  private drawMap(): Graphics {
    const { map } = this.game;
    const g = new Graphics();
    g.rect(0, 0, map.cols * TILE, map.rows * TILE).fill(0x10141c);
    for (let r = 0; r < map.rows; r++)
      for (let c = 0; c < map.cols; c++)
        if (map.isPath(c, r)) g.rect(c * TILE, r * TILE, TILE, TILE).fill(0x2a2418);
    for (let x = 0; x <= map.cols; x++) g.moveTo(x * TILE, 0).lineTo(x * TILE, map.rows * TILE);
    for (let y = 0; y <= map.rows; y++) g.moveTo(0, y * TILE).lineTo(map.cols * TILE, y * TILE);
    g.stroke({ color: 0x1c2230, width: 1 });
    const last = map.px.length - 1;
    g.circle(map.px[last], map.py[last], TILE * 0.7).fill(0x3a86ff);
    g.circle(map.px[last], map.py[last], TILE * 0.7).stroke({ color: 0xa0c4ff, width: 2 });
    return g;
  }

  private drawTowers() {
    const g = this.towerLayer.clear();
    for (const t of this.game.towers) {
      const x0 = t.c * TILE;
      const y0 = t.r * TILE;
      g.rect(x0 + 3, y0 + 3, TILE - 6, TILE - 6).fill(0x2c3547).stroke({ color: 0x4a5670, width: 1 });
      if (!t.gem) continue;
      // Klejnot: romb w kolorze, mieszany = kilka pasków; stopień = liczba kropek.
      const cx = t.x;
      const cy = t.y;
      const s = 8;
      const cols = t.gem.colors;
      g.poly([cx, cy - s, cx + s, cy, cx, cy + s, cx - s, cy]).fill(GEM_HEX[cols[0]]);
      if (cols.length > 1) {
        for (let k = 1; k < cols.length; k++) g.circle(cx - 6 + k * 4, cy, 2).fill(GEM_HEX[cols[k]]);
      }
      const dots = Math.min(t.gem.grade, 10);
      for (let k = 0; k < dots; k++) g.rect(x0 + 4 + k * 2.4, y0 + TILE - 6, 1.6, 2).fill(0xffffff);
    }
    this.drawnTowersVersion = this.game.towersVersion;
  }

  private drawOverlay() {
    const g = this.overlay.clear();
    const { ui, game } = this;
    const sel = ui.selected;
    if (sel?.gem) {
      g.circle(sel.x, sel.y, sel.gem.stats.range).fill({ color: 0x3a86ff, alpha: 0.08 }).stroke({ color: 0x3a86ff, width: 1, alpha: 0.6 });
    }
    if (sel) g.rect(sel.c * TILE + 1, sel.r * TILE + 1, TILE - 2, TILE - 2).stroke({ color: 0xffffff, width: 2 });

    const { hoverC: c, hoverR: r } = ui;
    if (c < 0) return;
    const x0 = c * TILE;
    const y0 = r * TILE;
    if (ui.mode.kind === 'tower') {
      const ok = game.canBuildAt(c, r) === null && game.mana >= game.nextTowerCost;
      g.rect(x0 + 1, y0 + 1, TILE - 2, TILE - 2).fill({ color: ok ? 0x06d6a0 : 0xef476f, alpha: 0.35 });
    } else if (game.towerAtTile(c, r)) {
      g.rect(x0 + 1, y0 + 1, TILE - 2, TILE - 2).stroke({ color: 0xcfd6e4, width: 1, alpha: 0.6 });
    }
  }

  private syncEnemies() {
    const e = this.game.enemies;
    const parts = this.enemyLayer.particleChildren;
    while (this.enemyPool.length < e.count) this.enemyPool.push(new Particle({ texture: this.circle, anchorX: 0.5, anchorY: 0.5 }));
    const changed = parts.length !== e.count;
    parts.length = e.count;
    const tex = this.circle.width;
    for (let i = 0; i < e.count; i++) {
      const p = this.enemyPool[i];
      parts[i] = p;
      const k = e.kind[i];
      p.x = e.x[i] + e.lane[i] * 0.5;
      p.y = e.y[i] + e.lane[i] * 0.5;
      const s = (this.enemySizes[k] * TILE * 2) / tex;
      p.scaleX = s;
      p.scaleY = s;
      // Status: zatruty → zielonkawy, spowolniony → niebieskawy.
      let tint = this.enemyTints[k];
      if (e.poisonTime[i] > 0) tint = mix(tint, 0x06d6a0);
      if (e.slowTime[i] > 0) tint = mix(tint, 0x4cc9f0);
      p.tint = tint;
      p.alpha = 0.35 + 0.65 * (e.hp[i] / e.maxHp[i]);
    }
    if (changed) this.enemyLayer.update();
  }

  private syncShots() {
    const pr = this.game.projectiles;
    const parts = this.shotLayer.particleChildren;
    while (this.shotPool.length < pr.count) this.shotPool.push(new Particle({ texture: this.circle, anchorX: 0.5, anchorY: 0.5 }));
    const changed = parts.length !== pr.count;
    parts.length = pr.count;
    const tex = this.circle.width;
    for (let i = 0; i < pr.count; i++) {
      const p = this.shotPool[i];
      parts[i] = p;
      p.x = pr.x[i];
      p.y = pr.y[i];
      const s = (pr.crit[i] ? 7 : 4) / tex;
      p.scaleX = s;
      p.scaleY = s;
      p.tint = this.shotTints[pr.color[i]];
    }
    if (changed) this.shotLayer.update();
  }

  private drawFx(realDt: number) {
    const src = this.game.chainFx;
    for (const f of src) this.fx.push([f.x1, f.y1, f.x2, f.y2, this.shotTints[f.color], 0.25]);
    src.length = 0;
    if (this.fx.length > 400) this.fx.splice(0, this.fx.length - 400);
    const g = this.fxLayer.clear();
    this.fx = this.fx.filter((f) => (f[5] -= realDt) > 0);
    for (const f of this.fx) g.moveTo(f[0], f[1]).lineTo(f[2], f[3]).stroke({ color: f[4], width: 2, alpha: f[5] * 4 });
  }

  render(realDt: number) {
    if (this.drawnTowersVersion !== this.game.towersVersion) this.drawTowers();
    this.drawFx(realDt);
    this.syncEnemies();
    this.syncShots();
    this.drawOverlay();
  }
}

/** Mieszanie kolorów 50/50. */
function mix(a: number, b: number): number {
  const r = (((a >> 16) & 255) + ((b >> 16) & 255)) >> 1;
  const g = (((a >> 8) & 255) + ((b >> 8) & 255)) >> 1;
  const bl = ((a & 255) + (b & 255)) >> 1;
  return (r << 16) | (g << 8) | bl;
}
