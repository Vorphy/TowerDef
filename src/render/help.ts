import { COLORS } from '../core/gems';
import { GEM_EFFECT, GEM_HEX, GEM_NAME, hexCss } from './colors';
import { SHORTCUTS, type KeyBindings } from './keys';

const SEEN_KEY = 'towerdef.helpSeen.v1';

/** Okno „Jak grać" + ściąga skrótów (budowana z SHORTCUTS). Na czas otwarcia gra jest pauzowana. */
export class Help {
  private readonly el: HTMLElement;
  private resume: (() => void) | null = null;

  constructor(private readonly keys: KeyBindings, private readonly pause: () => () => void, autoOpen = true) {
    this.el = document.createElement('div');
    this.el.className = 'help';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="help-box" role="dialog" aria-label="Jak grać">${this.content()}</div>`;
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (ev) => {
      if (ev.target === this.el || (ev.target as HTMLElement).closest('[data-close]')) this.close();
    });

    let seen = false;
    try { seen = localStorage.getItem(SEEN_KEY) === '1'; } catch { /* prywatne okno itp. */ }
    if (!seen && autoOpen) this.open();
  }

  get isOpen() {
    return !this.el.hidden;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    if (this.isOpen) return;
    this.el.hidden = false;
    this.resume = this.pause();
    this.keys.modal = (k) => {
      if (k === 'escape' || k === 'h' || k === '?' || k === 'enter' || k === ' ') this.close();
      return true;
    };
  }

  close() {
    if (!this.isOpen) return;
    this.el.hidden = true;
    this.keys.modal = null;
    this.resume?.();
    this.resume = null;
    try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignoruj */ }
  }

  destroy() {
    this.close();
    this.el.remove();
  }

  private content(): string {
    const gems = COLORS.map(
      (c) => `<li><i class="gi" style="background:${hexCss(GEM_HEX[c])}"></i><b>${GEM_NAME[c]}</b> — ${GEM_EFFECT[c].text}</li>`,
    ).join('');
    const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
    const table = groups
      .map((g) => `<h3>${g}</h3><table>${SHORTCUTS.filter((s) => s.group === g)
        .map((s) => `<tr><td class="k">${s.display.map((d) => (d === '+' ? '+' : `<kbd>${d}</kbd>`)).join(' ')}</td><td>${s.label}</td></tr>`)
        .join('')}</table>`)
      .join('');
    return `
      <button class="close" data-close aria-label="Zamknij">✕</button>
      <h2>Jak grać</h2>
      <ol>
        <li><b>Mana to Twoje pieniądze i życie.</b> Płacisz nią za wieże i klejnoty. Dostajesz ją z czasem, za zabitych wrogów i za wcześniejsze wzywanie fal.</li>
        <li><b>Wrogowie idą ścieżką do niebieskiego rdzenia.</b> Kto dojdzie, wraca na start, ale zabiera manę (tym więcej, im więcej ma HP). Gdy many zabraknie — przegrywasz.</li>
        <li><b>Postaw wieżę</b> obok ścieżki i <b>włóż do niej klejnot</b>. Wieża bez klejnotu nie strzela.</li>
        <li><b>Ulepszaj klejnoty</b> (U) — każdy stopień to więcej obrażeń, zasięgu i szybkostrzelności, ale koszt się podwaja.</li>
        <li><b>Łącz klejnoty</b> — przeciągnij jeden na drugi. Dwa tego samego stopnia dają stopień wyżej. Różne kolory łączą efekty w jednym klejnocie (słabsze niż czyste).</li>
        <li><b>Wygrywasz</b>, gdy przetrwasz wszystkie fale.</li>
      </ol>
      <h3>Kolory klejnotów</h3>
      <ul class="gems">${gems}</ul>
      <h2>Skróty</h2>
      ${table}
      <p class="foot">Pomoc otworzysz zawsze klawiszem <kbd>H</kbd> lub przyciskiem <b>?</b>. Na czas czytania gra jest wstrzymana.</p>
      <button class="ok" data-close>Grajmy!</button>`;
  }
}
