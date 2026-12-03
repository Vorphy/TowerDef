import type { Color } from '../core/gems';

/** Kolory klejnotów na ekranie (robocze – do zmiany przy wyborze motywu). */
export const GEM_HEX: Record<Color, number> = {
  yellow: 0xffd166,
  green: 0x06d6a0,
  blue: 0x4cc9f0,
  red: 0xef476f,
  orange: 0xf8961e,
  purple: 0x9d4edd,
  black: 0x8d99ae,
};

export const GEM_NAME: Record<Color, string> = {
  yellow: 'Żółty',
  green: 'Zielony',
  blue: 'Niebieski',
  red: 'Czerwony',
  orange: 'Pomarańczowy',
  purple: 'Fioletowy',
  black: 'Czarny',
};

/** Opis efektu koloru. `active` = efekt już działa w grze. */
export const GEM_EFFECT: Record<Color, { text: string; active: boolean }> = {
  yellow: { text: 'trafienia krytyczne', active: true },
  green: { text: 'trucizna (etap 3)', active: false },
  blue: { text: 'spowolnienie (etap 3)', active: false },
  red: { text: 'łańcuch trafień (etap 3)', active: false },
  orange: { text: 'wysysanie many (etap 3)', active: false },
  purple: { text: 'zdzieranie pancerza (etap 3)', active: false },
  black: { text: 'bloodbound (etap 3)', active: false },
};

export const hexCss = (n: number) => '#' + n.toString(16).padStart(6, '0');
