/**
 * Jedno źródło prawdy o skrótach: z tej listy korzysta obsługa klawiatury i ściąga w oknie pomocy.
 * Dodając nową akcję, dopisz ją tutaj – ściąga zaktualizuje się sama.
 */

export type Action =
  | 'tower' | 'gem' | 'upgrade' | 'sell' | 'cancel'
  | 'early' | 'pause' | 'speed' | 'help';

export interface Shortcut {
  group: 'Budowa i klejnoty' | 'Mysz' | 'Gra';
  /** Jak klawisz wygląda w ściądze. */
  display: string[];
  label: string;
  /** Wartości `KeyboardEvent.key` (małe litery). Puste = akcja tylko myszą. */
  keys?: string[];
  action?: Action;
  /** Argument dla akcji – osobny dla każdego klawisza z `keys`. */
  args?: (string | number)[];
}

export const SHORTCUTS: Shortcut[] = [
  { group: 'Budowa i klejnoty', display: ['T'], label: 'Tryb budowy wieży (klikaj wolne pola)', keys: ['t'], action: 'tower' },
  {
    group: 'Budowa i klejnoty',
    display: ['Q', 'W', 'E', 'R', 'A', 'S', 'D'],
    label: 'Stwórz klejnot: żółty, zielony, niebieski, czerwony, pomarańczowy, fioletowy, czarny. Nad pustą wieżą lub slotem trafia tam, inaczej do ekwipunku.',
    keys: ['q', 'w', 'e', 'r', 'a', 's', 'd'],
    action: 'gem',
    args: [0, 1, 2, 3, 4, 5, 6],
  },
  { group: 'Budowa i klejnoty', display: ['U'], label: 'Ulepsz klejnot pod kursorem (albo w zaznaczonej wieży)', keys: ['u'], action: 'upgrade' },
  { group: 'Budowa i klejnoty', display: ['X'], label: 'Sprzedaj klejnot pod kursorem (zwrot 50% ceny)', keys: ['x'], action: 'sell' },
  { group: 'Mysz', display: ['LPM'], label: 'Zaznacz wieżę / zbuduj w trybie budowy' },
  { group: 'Mysz', display: ['Przeciągnij'], label: 'Przenieś klejnot. Upuszczony na inny klejnot łączy się z nim.' },
  { group: 'Mysz', display: ['Shift', '+', 'Przeciągnij'], label: 'Zamień klejnoty miejscami bez łączenia' },
  { group: 'Mysz', display: ['PPM', 'Esc'], label: 'Anuluj tryb / odznacz', keys: ['escape'], action: 'cancel' },
  { group: 'Gra', display: ['Spacja'], label: 'Wezwij następną falę wcześniej (bonus many)', keys: [' '], action: 'early' },
  { group: 'Gra', display: ['P'], label: 'Pauza', keys: ['p'], action: 'pause' },
  { group: 'Gra', display: ['1', '2', '3'], label: 'Prędkość x1 / x3 / x9', keys: ['1', '2', '3'], action: 'speed', args: [1, 3, 9] },
  { group: 'Gra', display: ['H', '?'], label: 'Pomoc i ta ściąga', keys: ['h', '?'], action: 'help' },
];

type Handler = (arg?: string | number) => void;

/** Jeden nasłuch klawiatury dla całej gry. */
export class KeyBindings {
  private readonly handlers = new Map<Action, Handler>();
  private readonly abort = new AbortController();
  /** Gdy ustawione, dostaje każdy klawisz jako pierwsze (np. otwarte okno pomocy). Zwraca true = obsłużone. */
  modal: ((key: string) => boolean) | null = null;

  constructor() {
    window.addEventListener('keydown', (ev) => this.onKey(ev), { signal: this.abort.signal });
  }

  on(action: Action, h: Handler) {
    this.handlers.set(action, h);
  }

  destroy() {
    this.abort.abort();
  }

  private onKey(ev: KeyboardEvent) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
    const key = ev.key.toLowerCase();
    if (this.modal) {
      if (this.modal(key)) ev.preventDefault();
      return;
    }
    for (const s of SHORTCUTS) {
      const k = s.keys?.indexOf(key) ?? -1;
      if (k < 0 || !s.action) continue;
      const h = this.handlers.get(s.action);
      if (!h) return;
      ev.preventDefault();
      h(s.args?.[k]);
      return;
    }
  }
}
