import type { Game } from '../core/game';
import type { FixedLoop } from '../core/loop';
import { waveSpec } from '../core/waves';

/** Pasek informacji i przycisków w zwykłym HTML – lekki i bez kosztu w rendererze. */
export class Hud {
  private readonly el: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly next: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly speedBtns: HTMLButtonElement[] = [];
  private fps = 60;
  private readonly abort = new AbortController();

  constructor(private readonly game: Game, private readonly loop: FixedLoop, onRestart: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="stats"></div>
      <div class="next"></div>
      <div class="controls">
        <button data-act="early" title="Spacja">Wezwij falę ▶</button>
        <span class="sep"></span>
        <button data-speed="0" title="P">⏸</button>
        <button data-speed="1" title="1">x1</button>
        <button data-speed="3" title="2">x3</button>
        <button data-speed="9" title="3">x9</button>
      </div>
      <div class="banner" hidden></div>`;
    document.getElementById('board')!.after(this.el);
    this.stats = this.el.querySelector('.stats')!;
    this.next = this.el.querySelector('.next')!;
    this.banner = this.el.querySelector('.banner')!;

    this.el.querySelector<HTMLButtonElement>('[data-act=early]')!.onclick = () => game.callWaveEarly();
    this.el.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => {
      this.speedBtns.push(b);
      b.onclick = () => this.setSpeed(Number(b.dataset.speed));
    });
    this.banner.onclick = onRestart;

    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Space') { ev.preventDefault(); game.callWaveEarly(); }
      else if (ev.key === 'p' || ev.key === 'P') this.setSpeed(loop.speed === 0 ? 1 : 0);
      else if (ev.key === '1') this.setSpeed(1);
      else if (ev.key === '2') this.setSpeed(3);
      else if (ev.key === '3') this.setSpeed(9);
    }, { signal: this.abort.signal });
    this.setSpeed(1);
  }

  private setSpeed(s: number) {
    this.loop.speed = s;
    for (const b of this.speedBtns) b.classList.toggle('on', Number(b.dataset.speed) === s);
  }

  update(realDt: number) {
    const g = this.game;
    if (realDt > 0) this.fps += (1 / realDt - this.fps) * 0.05;
    const w = g.waves;
    this.stats.textContent =
      `Mana ${fmt(g.mana)}  ·  Fala ${w.started}/${w.def.total}  ·  Wrogów ${g.enemies.count}` +
      `  ·  Zabici ${g.kills}  ·  Odesłani ${g.banished}  ·  ${this.fps.toFixed(0)} FPS`;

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
    this.abort.abort();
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
