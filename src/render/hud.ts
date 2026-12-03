import type { Game } from '../core/game';
import type { FixedLoop } from '../core/loop';
import { waveSpec } from '../core/waves';
import type { KeyBindings } from './keys';

/** Pasek informacji i przycisków w zwykłym HTML – lekki i bez kosztu w rendererze. */
export class Hud {
  private readonly el: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly next: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly perfEl: HTMLElement;
  private readonly speedBtns: HTMLButtonElement[] = [];
  private fps = 60;
  private simMs = 0;
  private drawMs = 0;
  /** Prędkość sprzed pauzy (do wznowienia klawiszem P). */
  private lastSpeed = 1;

  constructor(private readonly game: Game, private readonly loop: FixedLoop, keys: KeyBindings, onRestart: () => void, onHelp: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="stats"></div>
      <div class="perf dim"></div>
      <div class="next"></div>
      <div class="controls">
        <button data-act="early" title="Spacja">Wezwij falę ▶</button>
        <span class="sep"></span>
        <button data-speed="0" title="P">⏸</button>
        <button data-speed="1" title="1">x1</button>
        <button data-speed="3" title="2">x3</button>
        <button data-speed="9" title="3">x9</button>
        <button data-act="help" title="H">?</button>
      </div>
      <div class="banner" hidden></div>`;
    document.getElementById('side')!.prepend(this.el);
    this.stats = this.el.querySelector('.stats')!;
    this.next = this.el.querySelector('.next')!;
    this.banner = this.el.querySelector('.banner')!;
    this.perfEl = this.el.querySelector('.perf')!;

    this.el.querySelector<HTMLButtonElement>('[data-act=early]')!.onclick = () => game.callWaveEarly();
    this.el.querySelector<HTMLButtonElement>('[data-act=help]')!.onclick = onHelp;
    this.el.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => {
      this.speedBtns.push(b);
      b.onclick = () => this.setSpeed(Number(b.dataset.speed));
    });
    this.banner.onclick = onRestart;

    keys.on('early', () => game.callWaveEarly());
    keys.on('pause', () => this.setSpeed(loop.speed === 0 ? this.lastSpeed : 0));
    keys.on('speed', (s) => this.setSpeed(Number(s)));
    this.setSpeed(1);
  }

  /** Czas symulacji i rysowania w tej klatce (ms) – wygładzany. */
  perf(sim: number, draw: number) {
    this.simMs += (sim - this.simMs) * 0.05;
    this.drawMs += (draw - this.drawMs) * 0.05;
  }

  setSpeed(s: number) {
    if (this.loop.speed > 0) this.lastSpeed = this.loop.speed;
    this.loop.speed = s;
    for (const b of this.speedBtns) b.classList.toggle('on', Number(b.dataset.speed) === s);
  }

  /** Pauzuje i zwraca funkcję przywracającą poprzednią prędkość. */
  pause(): () => void {
    const prev = this.loop.speed;
    this.setSpeed(0);
    return () => this.setSpeed(prev);
  }

  update(realDt: number) {
    const g = this.game;
    if (realDt > 0) this.fps += (1 / realDt - this.fps) * 0.05;
    const w = g.waves;
    this.stats.textContent =
      `Mana ${fmt(g.mana)}  ·  Fala ${w.started}/${w.def.total}  ·  Wrogów ${g.enemies.count}` +
      `  ·  Zabici ${g.kills}  ·  Odesłani ${g.banished}`;
    this.perfEl.textContent =
      `${this.fps.toFixed(0)} FPS · symulacja ${this.simMs.toFixed(1)} ms · rysowanie ${this.drawMs.toFixed(1)} ms · pocisków ${g.projectiles.count}`;

    const nxt = w.next();
    if (nxt) {
      const t = w.def.types[nxt.type];
      const bonus = Math.max(0, w.timer) * w.def.earlyBonusPerSecond * (1 + w.started * 0.1);
      this.next.textContent =
        `Następna: ${t.name} ×${nxt.count}, HP ${fmt(nxt.hp)}, pancerz ${fmt(nxt.armor)} — za ${Math.ceil(w.timer)} s` +
        ` (wezwij teraz: +${fmt(bonus)} many)`;
    } else {
      const last = waveSpec(w.def, w.def.total - 1);
      this.next.textContent = `Wszystkie fale wypuszczone (ostatnia: HP ${fmt(last.hp)})`;
    }

    if (g.state !== 'playing') {
      this.banner.hidden = false;
      this.banner.textContent = g.state === 'won' ? 'Wygrana! Kliknij, aby zagrać ponownie' : 'Porażka — rdzeń padł. Kliknij, aby zagrać ponownie';
    }
  }

  destroy() {
    this.el.remove();
  }
}

/** Formatowanie dużych liczb: 1234 → 1.23k, 1.5e12 → 1.50T, dalej notacja naukowa. */
export function fmt(n: number): string {
  const a = Math.abs(n);
  if (a < 1000) return a < 10 && a % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString();
  const units = ['k', 'M', 'B', 'T'];
  let u = -1;
  let v = n;
  while (Math.abs(v) >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  if (Math.abs(v) >= 1000) return n.toExponential(2).replace('+', '');
  return v.toFixed(2) + units[u];
}
