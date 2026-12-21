// A piece broken into systems of whole bars that fit a width, each laid out on its own, for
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
  /** Pixels from the top of the page. */
  top: number;
}

/** `lane` leaves room above and below the staves of each system for marks. */
export function systemsFor(score: Score, width: number, showFingers: boolean, lane = 0): System[] {
  if (width <= 0) return [];
  const sp = Math.max(6.5, Math.min(10, width / 90));
  const hands = score.hands.length ? score.hands : (['R'] as Hand[]);
  const whole = layoutSheet(score, { height: 0, sp, showFingers, hands });
  const margin = 3 * sp;
  let top = 0;
  const parts = systemsOf(score, whole.x0, whole.pxPerBeat, width, margin);
  return parts.map((sys, i) => {
    const part = sliceScore(score, sys.from, sys.to);
    // Stretch a system across the page unless it holds too little to fill it.
    const fill = (width - whole.x0 - margin) / (sys.to - sys.from);
    const natural = whole.x0 + (sys.to - sys.from) * whole.pxPerBeat;
    const layout = layoutSheet(part.score, { height: 0, sp, showFingers, hands, pxPerBeat: natural > 0.6 * width ? fill : undefined, final: i === parts.length - 1 });
    // Map each note back to its id in the whole piece; only the first system shows the time signature.
    const items = layout.items
      .filter((it) => i === 0 || !(it.t === 'glyph' && it.name.startsWith('timeSig')))
      .map((it) => ('note' in it && it.note !== undefined ? ({ ...it, note: part.ids[it.note] } as Item) : it));
    top += layout.height + 2 * lane;
    return { ...sys, layout, items, top: top - layout.height - lane };
  });
}

/** An element's width, kept up to date. */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
