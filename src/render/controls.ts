import type { Application } from 'pixi.js';
import { EFFECTS, type Game, type GemLoc } from '../core/game';
import { bloodboundMult, COLORS, dps, type Gem } from '../core/gems';
import { TILE } from '../core/map';
import { TARGETING, TARGETING_LABEL, type Targeting } from '../core/towers';
import { GEM_EFFECT, GEM_HEX, GEM_NAME, hexCss } from './colors';
import { fmt } from './hud';
import { SHORTCUTS, type KeyBindings } from './keys';
import type { UiState } from './view';

const GEM_KEYS = SHORTCUTS.find((s) => s.action === 'gem')!.display;

/** Ikona klejnotu w HTML: romb w kolorze (mieszany = paski kolorów) + stopień. */
export function gemIcon(g: Gem): string {
  const cols = g.colors.map((c) => hexCss(GEM_HEX[c]));
  const bg = cols.length === 1 ? cols[0] : `linear-gradient(135deg, ${cols.map((c, k) => `${c} ${(k / cols.length) * 100}% ${((k + 1) / cols.length) * 100}%`).join(', ')})`;
  return `<span class="gem-ico"><i style="background:${bg}"></i><b>${g.grade}</b></span>`;
}

/** Opis klejnotu: nazwa, statystyki, efekty. */
export function gemInfo(g: Gem, game: Game): string {
  const s = g.stats;
  const colors = g.colors.map((c) => GEM_NAME[c]).join(' + ');
  const fx: string[] = [];
  if (s.critChance > 0) fx.push(`Krytyk ${(Math.min(1, s.critChance) * 100).toFixed(1)}% ×${(1 + s.critMult).toFixed(2)}`);
  if (s.poison > 0) fx.push(`Trucizna ${fmt(s.poison)}/s przez ${EFFECTS.poisonTime} s`);
  if (s.slow > 0) fx.push(`Spowolnienie ${(Math.min(EFFECTS.slowCap, s.slow) * 100).toFixed(0)}% przez ${EFFECTS.slowTime} s`);
  if (s.chain > 0) fx.push(`Łańcuch ${s.chain.toFixed(2)} przeskoku`);
  if (s.leech > 0) fx.push(`Mana ${fmt(s.leech)} za trafienie`);
  if (s.armorTear > 0) fx.push(`Zdziera ${fmt(s.armorTear)} pancerza`);
  if (s.bloodbound > 0) fx.push(`Bloodbound ×${bloodboundMult(g).toFixed(2)} (${g.kills} zabójstw)`);
  return `
    <div class="row">${gemIcon(g)} <b>Klejnot g${g.grade}</b> <span>${colors}</span>
      <span class="dim">wartość ${g.value}× g1 · sprzedaż ${fmt(game.sellValue(g))}</span></div>
    <div class="row stats">
      <span>Obrażenia ${fmt(s.damageMin)}–${fmt(s.damageMax)}</span>
      <span>Zasięg ${(s.range / TILE).toFixed(2)} kr.</span>
      <span>Strzały ${s.fireRate.toFixed(2)}/s</span>
      <span>DPS ~${fmt(dps(g))}</span>
    </div>
    ${fx.length ? `<div class="row fx">${fx.map((f) => `<span>${f}</span>`).join('')}</div>` : ''}`;
}

interface Drag {
  from: GemLoc;
  x0: number;
  y0: number;
  active: boolean;
  ghost: HTMLElement | null;
}

/**
 * Sterowanie: pasek budowy, ekwipunek, panel wieży, podpowiedzi, przeciąganie klejnotów.
 * Przeciąganie działa jednakowo między slotami (HTML) a wieżami (canvas).
 */
export class Controls {
  readonly ui: UiState = { mode: { kind: 'none' }, hoverC: -1, hoverR: -1, selected: null };
  private readonly el: HTMLElement;
  private readonly towerBtn: HTMLButtonElement;
  private readonly gemBtns: HTMLButtonElement[] = [];
  private readonly slotsEl: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly msg: HTMLElement;
  private readonly tip: HTMLElement;
  private msgTimer = 0;
  private panelKey = '';
  private invKey = '';
  /** Slot pod kursorem (albo -1). */
  private hoverSlot = -1;
  private drag: Drag | null = null;
  private mouse = { x: 0, y: 0 };
  private readonly abort = new AbortController();

  constructor(private readonly app: Application, private readonly game: Game, keys: KeyBindings) {
    this.el = document.createElement('div');
    this.el.className = 'controls-panel';
    this.el.innerHTML = `
      <div class="tools">
        <button class="tool" data-tool="tower" title="T"></button>
        ${COLORS.map((c, k) => `
          <button class="tool gem" data-gem="${k}" title="${GEM_NAME[c]} — ${GEM_EFFECT[c].text} [${GEM_KEYS[k]}]">
            <i style="background:${hexCss(GEM_HEX[c])}"></i>${GEM_KEYS[k]}
          </button>`).join('')}
        <span class="gem-cost dim"></span>
      </div>
      <div class="inv-title">Ekwipunek <span class="dim">— tu trafiają nowe klejnoty; przeciągnij je na wieżę lub na siebie, by połączyć</span></div>
      <div class="inventory">
        <div class="slots">${game.inventory.map((_, i) => `<div class="slot" data-slot="${i}"></div>`).join('')}</div>
        <div class="slot trash" data-trash title="Upuść klejnot, żeby sprzedać (X)">🗑</div>
      </div>
      <div class="msg"></div>
      <div class="tower-panel" hidden></div>`;
    document.querySelector('.hud')!.after(this.el);

    this.tip = document.createElement('div');
    this.tip.className = 'tip';
    this.tip.hidden = true;
    document.body.appendChild(this.tip);

    this.towerBtn = this.el.querySelector('[data-tool=tower]')!;
    this.towerBtn.onclick = () => this.toggleTowerMode();
    this.el.querySelectorAll<HTMLButtonElement>('[data-gem]').forEach((b) => {
      this.gemBtns.push(b);
      b.onclick = () => this.createGem(Number(b.dataset.gem), true);
    });
    this.slotsEl = this.el.querySelector('.slots')!;
    this.panel = this.el.querySelector('.tower-panel')!;
    this.msg = this.el.querySelector('.msg')!;
    this.panel.addEventListener('click', (ev) => this.onPanelClick(ev));

    const sig = { signal: this.abort.signal };
    this.slotsEl.addEventListener('pointerdown', (ev) => {
      const i = slotIndex(ev.target);
      if (i >= 0 && ev.button === 0 && game.inventory[i]) this.startDrag({ kind: 'slot', i }, ev);
    }, sig);
    this.slotsEl.addEventListener('pointerover', (ev) => { this.hoverSlot = slotIndex(ev.target); }, sig);
    this.slotsEl.addEventListener('pointerleave', () => { this.hoverSlot = -1; }, sig);

    const canvas = app.canvas;
    canvas.addEventListener('pointermove', (ev) => { [this.ui.hoverC, this.ui.hoverR] = this.tileOf(ev); }, sig);
    canvas.addEventListener('pointerleave', () => { this.ui.hoverC = -1; }, sig);
    canvas.addEventListener('pointerdown', (ev) => this.onCanvasDown(ev), sig);
    canvas.addEventListener('contextmenu', (ev) => ev.preventDefault(), sig);
    window.addEventListener('pointermove', (ev) => this.onWindowMove(ev), sig);
    window.addEventListener('pointerup', (ev) => this.onWindowUp(ev), sig);

    keys.on('tower', () => this.toggleTowerMode());
    keys.on('gem', (k) => this.createGem(Number(k), false));
    keys.on('upgrade', () => this.upgrade());
    keys.on('sell', () => this.sell());
    keys.on('cancel', () => this.cancel());
  }

  destroy() {
    this.abort.abort();
    this.drag?.ghost?.remove();
    this.tip.remove();
    this.el.remove();
  }

  // ---------- Akcje ----------

  private toggleTowerMode() {
    this.ui.mode = this.ui.mode.kind === 'tower' ? { kind: 'none' } : { kind: 'tower' };
    this.towerBtn.classList.toggle('on', this.ui.mode.kind === 'tower');
  }

  private cancel() {
    if (this.ui.mode.kind !== 'none') this.toggleTowerMode();
    else this.ui.selected = null;
  }

  private say(text: string | null) {
    if (!text) return;
    this.msg.textContent = text;
    this.msgTimer = 2.5;
  }

  /** Klejnot pod kursorem: slot ekwipunku albo wieża na planszy. */
  private hoverLoc(): GemLoc | null {
    if (this.hoverSlot >= 0) return { kind: 'slot', i: this.hoverSlot };
    const ti = this.game.towerIndexAt(this.ui.hoverC, this.ui.hoverR);
    return ti >= 0 ? { kind: 'tower', i: ti } : null;
  }

  private selectedLoc(): GemLoc | null {
    const t = this.ui.selected;
    return t ? { kind: 'tower', i: this.game.towers.indexOf(t) } : null;
  }

  /**
   * Nowy klejnot. Z klawiatury: do pustej wieży/slotu pod kursorem. Z przycisku: do zaznaczonej pustej wieży.
   * W pozostałych przypadkach – do ekwipunku.
   */
  private createGem(k: number, fromButton: boolean) {
    const target = fromButton ? this.selectedLoc() : this.hoverLoc();
    this.say(this.game.createGem(COLORS[k], target ?? undefined));
  }

  private upgrade() {
    const loc = this.hoverLoc() ?? this.selectedLoc();
    if (!loc || !this.game.getGem(loc)) return this.say('Najedź na klejnot albo zaznacz wieżę z klejnotem');
    this.say(this.game.upgradeGem(loc));
  }

  private sell() {
    const loc = this.hoverLoc();
    if (!loc || !this.game.getGem(loc)) return this.say('Najedź na klejnot, który chcesz sprzedać');
    this.say(this.game.sellGem(loc));
  }

  // ---------- Mysz ----------

  private tileOf(ev: { clientX: number; clientY: number }): [number, number] {
    const rect = this.app.canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * this.app.screen.width;
    const y = ((ev.clientY - rect.top) / rect.height) * this.app.screen.height;
    return [Math.floor(x / TILE), Math.floor(y / TILE)];
  }

  private onCanvasDown(ev: PointerEvent) {
    if (ev.button === 2) return this.cancel();
    if (ev.button !== 0) return;
    const [c, r] = this.tileOf(ev);
    const { game, ui } = this;
    if (ui.mode.kind === 'tower') {
      const err = game.buildTower(c, r);
      if (err) this.say(err);
      else ui.selected = game.towerAtTile(c, r);
      return;
    }
    const ti = game.towerIndexAt(c, r);
    ui.selected = ti >= 0 ? game.towers[ti] : null;
    if (ti >= 0 && game.towers[ti].gem) this.startDrag({ kind: 'tower', i: ti }, ev);
  }

  private startDrag(from: GemLoc, ev: PointerEvent) {
    this.drag = { from, x0: ev.clientX, y0: ev.clientY, active: false, ghost: null };
    ev.preventDefault();
  }

  private onWindowMove(ev: PointerEvent) {
    this.mouse.x = ev.clientX;
    this.mouse.y = ev.clientY;
    const d = this.drag;
    if (!d) return;
    if (!d.active && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) > 5) {
      const gem = this.game.getGem(d.from);
      if (!gem) { this.drag = null; return; }
      d.active = true;
      d.ghost = document.createElement('div');
      d.ghost.className = 'drag-ghost';
      d.ghost.innerHTML = gemIcon(gem);
      document.body.appendChild(d.ghost);
    }
    if (d.ghost) d.ghost.style.transform = `translate(${ev.clientX - 14}px, ${ev.clientY - 14}px)`;
  }

  private onWindowUp(ev: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    if (!d?.active) return;
    d.ghost?.remove();
    const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
    let to: GemLoc | null = null;
    if (el?.closest('[data-trash]')) return this.say(this.game.sellGem(d.from));
    const si = slotIndex(el);
    if (si >= 0) to = { kind: 'slot', i: si };
    else if (el === this.app.canvas) {
      const [c, r] = this.tileOf(ev);
      const ti = this.game.towerIndexAt(c, r);
      if (ti >= 0) to = { kind: 'tower', i: ti };
      else return this.say('Upuść klejnot na wieżę, slot albo kosz');
    }
    if (!to) return;
    this.say(ev.shiftKey ? this.game.swapGems(d.from, to) : this.game.moveGem(d.from, to));
    if (to.kind === 'tower') this.ui.selected = this.game.towers[to.i];
  }

  private onPanelClick(ev: MouseEvent) {
    const b = (ev.target as HTMLElement).closest('button');
    const t = this.ui.selected;
    if (!b || !t) return;
    const loc: GemLoc = { kind: 'tower', i: this.game.towers.indexOf(t) };
    const act = b.dataset.act;
    if (act === 'upgrade') this.say(this.game.upgradeGem(loc));
    else if (act === 'sell') this.say(this.game.sellGem(loc));
    else if (act === 'unequip') {
      const s = this.game.freeSlot();
      this.say(s < 0 ? 'Ekwipunek pełny' : this.game.moveGem(loc, { kind: 'slot', i: s }));
    } else if (b.dataset.target) this.game.setTargeting(t, b.dataset.target as Targeting);
    this.panelKey = '';
  }

  // ---------- Odświeżanie co klatkę ----------

  update(realDt: number) {
    const { game } = this;
    this.towerBtn.textContent = `Wieża [T] — ${fmt(game.nextTowerCost)}`;
    this.towerBtn.classList.toggle('poor', game.mana < game.nextTowerCost);
    this.el.querySelector('.gem-cost')!.textContent = `Klejnot g1: ${fmt(game.gemPrice(1))} many`;
    const poor = game.mana < game.gemPrice(1);
    for (const b of this.gemBtns) b.classList.toggle('poor', poor);

    if (this.msgTimer > 0) {
      this.msgTimer -= realDt;
      if (this.msgTimer <= 0) this.msg.textContent = '';
    }
    this.renderInventory();
    this.renderPanel();
    this.renderTip();
  }

  private renderInventory() {
    const key = String(this.game.towersVersion);
    if (key === this.invKey) return;
    this.invKey = key;
    this.game.inventory.forEach((g, i) => {
      const el = this.slotsEl.children[i] as HTMLElement;
      el.innerHTML = g ? gemIcon(g) : '';
      el.classList.toggle('full', !!g);
    });
  }

  private renderTip() {
    const loc = this.drag?.active ? null : this.hoverLoc();
    const gem = loc ? this.game.getGem(loc) : null;
    // Wieża zaznaczona ma już panel – podpowiedź tylko dla innych klejnotów.
    const isSelected = loc?.kind === 'tower' && this.game.towers[loc.i] === this.ui.selected;
    if (!gem || isSelected) {
      this.tip.hidden = true;
      return;
    }
    this.tip.hidden = false;
    this.tip.innerHTML = gemInfo(gem, this.game);
    const x = Math.min(this.mouse.x + 16, window.innerWidth - this.tip.offsetWidth - 8);
    const y = Math.min(this.mouse.y + 16, window.innerHeight - this.tip.offsetHeight - 8);
    this.tip.style.transform = `translate(${x}px, ${y}px)`;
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
    const cost = g.upgradeCost(t.gem);
    // Przebudowa HTML tylko gdy coś się zmieniło (inaczej przyciski „migają" pod kursorem).
    const key = `${g.towersVersion}|${t.c},${t.r}|${t.targeting}|${t.kills}|${g.mana >= cost}`;
    if (key === this.panelKey) return;
    this.panelKey = key;

    if (!t.gem) {
      this.panel.innerHTML = `<b>Pusta wieża</b> — przeciągnij tu klejnot z ekwipunku albo najedź na wieżę i naciśnij klawisz koloru (Q W E R A S D).`;
      return;
    }
    this.panel.innerHTML = `
      ${gemInfo(t.gem, g)}
      <div class="row">
        <button data-act="upgrade" class="${g.mana < cost ? 'poor' : ''}">Ulepsz do g${t.gem.grade + 1} [U] — ${fmt(cost)}</button>
        <button data-act="unequip">Do ekwipunku</button>
        <button data-act="sell">Sprzedaj (+${fmt(g.sellValue(t.gem))})</button>
        <span class="sep"></span>
        ${TARGETING.map((m) => `<button data-target="${m}" class="${t.targeting === m ? 'on' : ''}">${TARGETING_LABEL[m]}</button>`).join('')}
      </div>
      <div class="row dim">Zabójstwa wieży: ${t.kills}</div>`;
  }
}

function slotIndex(target: EventTarget | null): number {
  const el = (target as HTMLElement | null)?.closest?.('[data-slot]') as HTMLElement | null;
  return el ? Number(el.dataset.slot) : -1;
}
