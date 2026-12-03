import { Application, Container, Graphics, Particle, ParticleContainer, Texture } from 'pixi.js';
import type { Game } from '../core/game';
import { TILE } from '../core/map';
import type { EnemyType } from '../core/waves';

/**
 * Rysowanie stanu gry. Najprostsza grafika: kratki, ścieżka, kółka.
 * Wrogowie idą przez ParticleContainer – jeden draw call niezależnie od ich liczby.
 */
export class GameView {
  readonly root = new Container();
  private readonly enemyLayer: ParticleContainer<Particle>;
  private readonly pool: Particle[] = [];
  private readonly tints: number[];
  private readonly sizes: number[];
  private readonly circle: Texture;

  constructor(app: Application, private readonly game: Game, types: EnemyType[]) {
    this.tints = types.map((t) => parseInt(t.color.slice(1), 16));
    this.sizes = types.map((t) => t.size);

    // Biała tekstura kółka – kolor nadajemy przez tint.
    const g = new Graphics().circle(32, 32, 32).fill(0xffffff);
    this.circle = app.renderer.generateTexture(g);
    g.destroy();

    this.root.addChild(this.drawMap());
    this.enemyLayer = new ParticleContainer<Particle>({
      dynamicProperties: { position: true, color: true, vertex: true },
    });
    this.root.addChild(this.enemyLayer);
    app.stage.addChild(this.root);
  }

  private drawMap(): Graphics {
    const { map } = this.game;
    const g = new Graphics();
    // Tło planszy.
    g.rect(0, 0, map.cols * TILE, map.rows * TILE).fill(0x10141c);
    // Ścieżka.
    for (let r = 0; r < map.rows; r++)
      for (let c = 0; c < map.cols; c++)
        if (map.isPath(c, r)) g.rect(c * TILE, r * TILE, TILE, TILE).fill(0x2a2418);
    // Siatka.
    for (let x = 0; x <= map.cols; x++) g.moveTo(x * TILE, 0).lineTo(x * TILE, map.rows * TILE);
    for (let y = 0; y <= map.rows; y++) g.moveTo(0, y * TILE).lineTo(map.cols * TILE, y * TILE);
    g.stroke({ color: 0x1c2230, width: 1 });
    // Rdzeń na końcu ścieżki.
    const last = map.px.length - 1;
    g.circle(map.px[last], map.py[last], TILE * 0.7).fill(0x3a86ff);
    g.circle(map.px[last], map.py[last], TILE * 0.7).stroke({ color: 0xa0c4ff, width: 2 });
    return g;
  }

  /** Synchronizuje cząsteczki z tablicami wrogów. Wołane co klatkę. */
  render() {
    const e = this.game.enemies;
    const parts = this.enemyLayer.particleChildren;
    while (this.pool.length < e.count) {
      const p = new Particle({ texture: this.circle, anchorX: 0.5, anchorY: 0.5 });
      this.pool.push(p);
    }
    const lengthChanged = parts.length !== e.count;
    parts.length = e.count;
    const texSize = this.circle.width;
    for (let i = 0; i < e.count; i++) {
      const p = this.pool[i];
      parts[i] = p;
      const k = e.kind[i];
      // Przesunięcie w poprzek ścieżki: prostopadle do kierunku ruchu (dla prostoty w obu osiach).
      p.x = e.x[i] + e.lane[i] * 0.5;
      p.y = e.y[i] + e.lane[i] * 0.5;
      const s = (this.sizes[k] * TILE * 2) / texSize;
      p.scaleX = s;
      p.scaleY = s;
      p.tint = this.tints[k];
      // Ranny wróg blednie.
      p.alpha = 0.35 + 0.65 * (e.hp[i] / e.maxHp[i]);
    }
    if (lengthChanged) this.enemyLayer.update();
  }
}
