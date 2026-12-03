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

/** Opis efektu koloru. */
export const GEM_EFFECT: Record<Color, { text: string }> = {
  yellow: { text: 'trafienia krytyczne – czasem wielokrotne obrażenia' },
  green: { text: 'trucizna – obrażenia w czasie, ignoruje pancerz' },
  blue: { text: 'spowolnienie wroga' },
  red: { text: 'łańcuch – pocisk przeskakuje na pobliskich wrogów' },
  orange: { text: 'wysysanie many – mana za każde trafienie' },
  purple: { text: 'zdzieranie pancerza przy każdym trafieniu' },
  black: { text: 'bloodbound – obrażenia rosną z zabójstwami tego klejnotu' },
};

export const hexCss = (n: number) => '#' + n.toString(16).padStart(6, '0');
