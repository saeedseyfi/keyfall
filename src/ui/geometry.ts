// Shared key geometry, so falling notes line up with the keys below them.
import { isBlackKey } from '../lib/music/theory';

export interface KeyGeom {
  midi: number;
  x: number;
  w: number;
  black: boolean;
}

export interface KeyLayout {
  lo: number;
  hi: number;
  width: number;
  whiteW: number;
  keys: KeyGeom[];
  byMidi: Map<number, KeyGeom>;
}

/** Where a black key sits relative to the gap between its white neighbours, in black-key widths. */
const BLACK_SHIFT: Record<number, number> = { 1: -0.12, 3: 0.12, 6: -0.15, 8: 0, 10: 0.15 };

export function keyLayout(lo: number, hi: number, width: number): KeyLayout {
  let a = lo;
  let b = hi;
  while (isBlackKey(a)) a--;
  while (isBlackKey(b)) b++;
  let whites = 0;
  for (let m = a; m <= b; m++) if (!isBlackKey(m)) whites++;
  const whiteW = width / Math.max(1, whites);
  const blackW = whiteW * 0.6;
  const keys: KeyGeom[] = [];
  let i = 0;
  for (let m = a; m <= b; m++) {
    if (isBlackKey(m)) {
      const gap = i * whiteW;
      const x = gap - blackW / 2 + BLACK_SHIFT[m % 12] * blackW;
      keys.push({ midi: m, x, w: blackW, black: true });
    } else {
      keys.push({ midi: m, x: i * whiteW, w: whiteW, black: false });
      i++;
    }
  }
  return { lo: a, hi: b, width, whiteW, keys, byMidi: new Map(keys.map((k) => [k.midi, k])) };
}

/** A keyboard range around a piece: from a C to a C, at least `minKeys` keys. */
export function rangeFor(lo: number, hi: number, minKeys = 25): [number, number] {
  let a = lo - (((lo % 12) + 12) % 12);
  let b = hi + ((12 - (hi % 12)) % 12);
  while (b - a + 1 < minKeys) {
    if (lo - a <= b - hi && a - 12 >= 21) a -= 12;
    else b += 12;
  }
  return [Math.max(21, a), Math.min(108, b)];
}
