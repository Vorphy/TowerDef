import type { Application } from 'pixi.js';
import type { Game } from '../core/game';
import { COLORS, dps, type Color } from '../core/gems';
import { TILE } from '../core/map';
import { TARGETING, TARGETING_LABEL } from '../core/towers';
import { GEM_EFFECT, GEM_HEX, GEM_NAME, hexCss } from './colors';
import { fmt } from './hud';
import type { UiState } from './view';

/**
 * Sterowanie: pasek budowy (wieża, klejnoty), panel zaznaczonej wieży i obsługa myszy/klawiatury.
 *
 * Mysz: LPM – akcja trybu / zaznaczenie wieży, PPM lub Esc – anuluj.
 * Klawisze: T – wieża, Q W E R A S D – klejnoty, U – ulepsz zaznaczony klejnot.
 */
const GEM_KEYS = ['q', 'w', 'e', 'r', 'a', 's', 'd'];

export class Controls {
  readonly ui: UiState = { mode: { kind: 'none' }, hoverC: -1, hoverR: -1, selected: null };
  private readonly el: HTMLElement;
  private readonly towerBtn: HTMLButtonElement;
  private readonly gemBtns = new Map<Color, HTMLButtonElement>();
  private readonly panel: HTMLElement;
  private readonly msg: HTMLElement;
  private msgTimer = 0;
  private panelKey = '';
  private readonly abort = new AbortController();

  constructor(private readonly app: Application, private readonly game: Game) {
    this.el = document.createElement('div');
    this.el.className = 'controls-panel';
    this.el.innerHTML = `
      <div class="tools">
        <button class="tool" data-tool="tower" title="T"></button>
        ${COLORS.map((c, k) => `
          <button class="tool gem" data-gem="${c}" title="${GEM_NAME[c]} — ${GEM_EFFECT[c].text} [${GEM_KEYS[k].toUpperCase()}]">
            <i style="background:${hexCss(GEM_HEX[c])}"></i>${GEM_KEYS[k].toUpperCase()}
          </button>`).join('')}
        <span class="gem-cost"></span>
      </div>
      <div class="msg"></div>
      <div class="tower-panel" hidden></div>`;
    document.querySelector('.hud')!.after(this.el);

    this.towerBtn = this.el.querySelector('[data-tool=tower]')!;
    this.towerBtn.onclick = () => this.setMode({ kind: 'tower' });
    this.el.querySelectorAll<HTMLButtonElement>('[data-gem]').forEach((b) => {
      const c = b.dataset.gem as Color;
      this.gemBtns.set(c, b);
      b.onclick = () => this.setMode({ kind: 'gem', color: c });
    });
    this.panel = this.el.querySelector('.tower-panel')!;
    this.msg = this.el.querySelector('.msg')!;
    this.panel.addEventListener('click', (ev) => this.onPanelClick(ev));

    const sig = { signal: this.abort.signal };
    const canvas = app.canvas;
    canvas.addEventListener('pointermove', (ev) => this.onMove(ev), sig);
    canvas.addEventListener('pointerleave', () => { this.ui.hoverC = -1; }, sig);
    canvas.addEventListener('pointerdown', (ev) => this.onDown(ev), sig);
    canvas.addEventListener('contextmenu', (ev) => ev.preventDefault(), sig);
    window.addEventListener('keydown', (ev) => this.onKey(ev), sig);
  }

  destroy() {
    this.abort.abort();
    this.el.remove();
  }

  private setMode(mode: UiState['mode']) {
    const same = JSON.stringify(mode) === JSON.stringify(this.ui.mode);
    this.ui.mode = same ? { kind: 'none' } : mode;
    this.towerBtn.classList.toggle('on', this.ui.mode.kind === 'tower');
    for (const [c, b] of this.gemBtns) b.classList.toggle('on', this.ui.mode.kind === 'gem' && this.ui.mode.color === c);
  }

  private say(text: string) {
    this.msg.textContent = text;
    this.msgTimer = 2.5;
  }

  private tileOf(ev: PointerEvent): [number, number] {
    const rect = this.app.canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * this.app.screen.width;
    const y = ((ev.clientY - rect.top) / rect.height) * this.app.screen.height;
    return [Math.floor(x / TILE), Math.floor(y / TILE)];
  }

  private onMove(ev: PointerEvent) {
    [this.ui.hoverC, this.ui.hoverR] = this.tileOf(ev);
  }

  private onDown(ev: PointerEvent) {
    if (ev.button === 2) {
      if (this.ui.mode.kind !== 'none') this.setMode({ kind: 'none' });
      else this.ui.selected = null;
      return;
    }
    if (ev.button !== 0) return;
    const [c, r] = this.tileOf(ev);
    const { game, ui } = this;
    const tower = game.towerAtTile(c, r);

    if (ui.mode.kind === 'tower') {
      const err = game.buildTower(c, r);
      if (err) this.say(err);
      else ui.selected = game.towerAtTile(c, r);
      return;
    }
    if (ui.mode.kind === 'gem') {
      if (!tower) return this.say('Kliknij wieżę, żeby włożyć klejnot');
      const err = game.placeNewGem(tower, ui.mode.color);
      if (err) this.say(err);
      ui.selected = tower;
      return;
    }
    ui.selected = tower;
  }

  private onKey(ev: KeyboardEvent) {
    if (ev.target instanceof HTMLInputElement) return;
    const k = ev.key.toLowerCase();
    if (k === 'escape') {
      if (this.ui.mode.kind !== 'none') this.setMode({ kind: 'none' });
      else this.ui.selected = null;
    } else if (k === 't') this.setMode({ kind: 'tower' });
    else if (k === 'u') this.upgradeSelected();
    else {
      const gi = GEM_KEYS.indexOf(k);
      if (gi >= 0) this.setMode({ kind: 'gem', color: COLORS[gi] });
    }
  }

  private upgradeSelected() {
    const t = this.ui.selected;
    if (!t) return this.say('Zaznacz wieżę z klejnotem');
    const err = this.game.upgradeGem(t);
    if (err) this.say(err);
  }

  private onPanelClick(ev: MouseEvent) {
    const b = (ev.target as HTMLElement).closest('button');
    const t = this.ui.selected;
    if (!b || !t) return;
    if (b.dataset.act === 'upgrade') this.upgradeSelected();
    if (b.dataset.target) this.game.setTargeting(t, b.dataset.target as (typeof TARGETING)[number]);
    this.panelKey = '';
  }

  /** Wołane co klatkę. */
  update(realDt: number) {
    const { game } = this;
    this.towerBtn.textContent = `Wieża [T] — ${fmt(game.nextTowerCost)}`;
    this.towerBtn.classList.toggle('poor', game.mana < game.nextTowerCost);
    this.el.querySelector('.gem-cost')!.textContent = `Klejnot g1: ${fmt(game.gemPrice(1))} many`;
    for (const b of this.gemBtns.values()) b.classList.toggle('poor', game.mana < game.gemPrice(1));

    if (this.msgTimer > 0) {
      this.msgTimer -= realDt;
      if (this.msgTimer <= 0) this.msg.textContent = '';
    }
    this.renderPanel();
  }

  private renderPanel() {
    const t = this.ui.selected;
    if (!t) {
      this.panel.hidden = true;
      this.panelKey = '';
      return;
    }
    this.panel.hidden = false;
    const g = this.game;
    const cost = g.upgradeCost(t);
    // Przebudowa HTML tylko gdy coś się zmieniło (inaczej przyciski „migają" pod kursorem).
    const key = `${g.towersVersion}|${t.c},${t.r}|${t.targeting}|${t.kills}|${g.mana >= cost}`;
    if (key === this.panelKey) return;
    this.panelKey = key;

    if (!t.gem) {
      this.panel.innerHTML = `<b>Pusta wieża</b> — wybierz klejnot (Q W E R A S D) i kliknij wieżę.`;
      return;
    }
    const s = t.gem.stats;
    const colors = t.gem.colors.map((c) => `<i style="background:${hexCss(GEM_HEX[c])}"></i>${GEM_NAME[c]}`).join(' + ');
    const crit = s.critChance > 0 ? `<span>Krytyk ${(s.critChance * 100).toFixed(1)}% ×${(1 + s.critMult).toFixed(2)}</span>` : '';
    this.panel.innerHTML = `
      <div class="row"><b>Klejnot g${t.gem.grade}</b> ${colors} <span class="dim">(wartość ${t.gem.value}× g1, zabójstw ${t.kills})</span></div>
      <div class="row stats">
        <span>Obrażenia ${fmt(s.damageMin)}–${fmt(s.damageMax)}</span>
        <span>Zasięg ${(s.range / TILE).toFixed(2)} kr.</span>
        <span>Strzały ${s.fireRate.toFixed(2)}/s</span>
        ${crit}
        <span>DPS ~${fmt(dps(t.gem))}</span>
      </div>
      <div class="row">
        <button data-act="upgrade" class="${g.mana < cost ? 'poor' : ''}">Ulepsz do g${t.gem.grade + 1} [U] — ${fmt(cost)}</button>
        <span class="sep"></span>
        ${TARGETING.map((m) => `<button data-target="${m}" class="${t.targeting === m ? 'on' : ''}">${TARGETING_LABEL[m]}</button>`).join('')}
      </div>`;
  }
}
