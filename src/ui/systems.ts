// A piece broken into systems of whole bars that fit a page, each laid out on its own, for
// the views that show the music as a page.
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Hand, Score } from '../lib/music/score';
import { layoutSheet, type Item, type SheetLayout } from '../lib/notation/layout';
import { sliceScore, systemsOf } from '../lib/notation/pages';

export interface System {
  from: number;
  to: number;
  layout: SheetLayout;
  items: Item[];
  /** Pixels from the top of the page, and the height it takes there. */
  top: number;
  room: number;
}

/** Sizes to draw a page at, as pixels of a staff space, largest first. */
const SIZES = [14, 13, 12, 11.5, 11, 10.5, 10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6];
/** The smallest that reads well from a music stand. */
const CLEAR = 8;

/**
 * Lays a piece out on a page: whole if it can be read at that size, or else with as many bars
 * in view as can. `lane` leaves room for marks above and below the staves of each system, in
 * staff spaces.
 */
export function systemsFor(score: Score, width: number, height: number, showFingers: boolean, lane = 0): System[] {
  if (width <= 0) return [];
  const hands = score.hands.length ? score.hands : (['R'] as Hand[]);
  // Measured in staff spaces, which every size is a multiple of.
  const natural = (first: boolean) => layoutSheet(score, { height: 0, sp: 1, showFingers, hands, page: { first, last: true } });
  const opening = natural(true);
  const { xOf } = opening;
  // The last bar line of a system stands before the beat after it.
  const after = xOf(score.length) - opening.width;
  const later = natural(false).x0;
  const tall = opening.height + 2 * lane;
  const tried = SIZES.map((sp) => {
    const [first, others] = [width / sp - opening.x0 + after, width / sp - later + after];
    const parts = systemsOf(score, xOf, first, others);
    // The bars in view at first: whole systems only, and at least the first.
    const last = parts[Math.max(1, Math.min(parts.length, Math.floor(height / (tall * sp)))) - 1];
    return { sp, parts, fits: parts.every((p, i) => xOf(p.to) - xOf(p.from) <= (i ? others : first)), all: parts.length * tall * sp <= height, beats: last.to };
  });
  const clear = tried.filter((t) => t.fits && t.sp >= CLEAR);
  const most = clear.reduce<(typeof tried)[number] | undefined>((a, t) => (a && a.beats >= t.beats - 1e-6 ? a : t), undefined);
  const { sp, parts } = clear.find((t) => t.all) ?? most ?? tried.find((t) => t.fits) ?? tried[tried.length - 1];

  let top = 0;
  return parts.map((sys, i) => {
    const part = sliceScore(score, sys.from, sys.to);
    const layout = layoutSheet(part.score, { height: 0, sp, showFingers, hands, page: { width, first: i === 0, last: i === parts.length - 1 } });
    // Map each note back to its id in the whole piece.
    const items = layout.items.map((it) => ('note' in it && it.note !== undefined ? ({ ...it, note: part.ids[it.note] } as Item) : it));
    const room = layout.height + 2 * lane * sp;
    top += room;
    return { ...sys, layout, items, top: top - room, room };
  });
}

/** An element's size, kept up to date. */
export function useSize<T extends HTMLElement>(): [RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/**
 * Whether a page `height` high shows one system and not the next, so that the player couldn't
 * read ahead: the music then slides past as one line instead.
 */
export function oneLine(systems: System[], height: number): boolean {
  return systems.length > 1 && systems[1].top + systems[1].room > height;
}

/** Scrolls a page so that the system being played and the one after it are in view, and only when they aren't. */
export function keepInView(page: HTMLElement, systems: System[], playing: number, offset = 0) {
  const sys = systems[playing];
  const next = systems[playing + 1] ?? sys;
  const top = offset + sys.top;
  if (top >= page.scrollTop && offset + next.top + next.room <= page.scrollTop + page.clientHeight) return;
  page.scrollTo({ top: Math.max(0, top - 4), behavior: 'smooth' });
}
