// Sheet music as a page: systems of whole bars one under another, with a cursor that moves
// along them, so the player reads ahead as on paper. Played notes take the hand's colour,
// missed ones turn red; a click moves to the bar under the pointer.
import { useEffect, useMemo, useRef } from 'react';
import type { Hand } from '../lib/music/score';
import { BAR_GAP } from '../lib/notation/layout';
import { HIT, MISSED, PENDING, type Loop, type PracticeSession } from '../lib/practice/session';
import { useFrame } from './frame';
import { renderItems } from './SheetView';
import { keepInView, systemsFor, useSize, type System } from './systems';

interface Props {
  session: PracticeSession;
  showFingers: boolean;
  /** Hands the player is playing; the others are drawn lighter. */
  userHands: Hand[];
  loop: Loop | null;
  onSeek: (beat: number) => void;
}

export function PageView({ session, showFingers, userHands, loop, onSeek }: Props) {
  const score = session.score;
  const [wrap, { width, height }] = useSize<HTMLDivElement>();
  const cursor = useRef<HTMLDivElement>(null);
  const userKey = userHands.join('');
  const systems = useMemo(() => systemsFor(score, width, height, showFingers), [score, width, height, showFingers]);

  const music = useMemo(() => {
    const users = new Set(userKey.split(''));
    const isAuto = (id: number) => !users.has(score.notes[id].hand);
    return systems.map((sys) => renderItems(sys.items, sys.layout.sp, isAuto, (id) => score.notes[id].hand));
  }, [systems, userKey, score]);

  // Noteheads by id, and the state each one is drawn in.
  const heads = useRef<Map<number, Element[]>>(new Map());
  const shown = useRef<Int8Array>(new Int8Array(0));
  const sysShown = useRef(-1);
  useEffect(() => {
    const map = new Map<number, Element[]>();
    wrap.current?.querySelectorAll('[data-n]').forEach((el) => {
      const id = Number((el as SVGElement).dataset.n);
      map.set(id, [...(map.get(id) ?? []), el]);
    });
    heads.current = map;
    shown.current = new Int8Array(score.notes.length).fill(-1);
    sysShown.current = -1;
  }, [music, score, wrap]);

  useFrame(() => {
    const s = session;
    const el = wrap.current;
    if (!el || !systems.length) return;
    let at = systems.findIndex((sys) => s.pos < sys.to - 1e-6);
    if (at < 0) at = systems.length - 1;
    const sys = systems[at];
    const top = sys.top;
    const staffTop = sys.layout.staves[0].top - 1.5 * sys.layout.sp;
    const staffBottom = sys.layout.staves[sys.layout.staves.length - 1].bottom + 1.5 * sys.layout.sp;
    const x = sys.layout.xOf(Math.min(s.pos, sys.to) - sys.from);
    if (cursor.current) {
      cursor.current.style.transform = `translate(${x.toFixed(1)}px, ${(top + staffTop).toFixed(1)}px)`;
      cursor.current.style.height = `${staffBottom - staffTop}px`;
    }
    if (at !== sysShown.current) {
      sysShown.current = at;
      keepInView(el, systems, at);
    }
    const step = s.currentStep();
    const current = new Set(step ? step.ids : []);
    if (!step && s.playing) {
      for (const n of s.notesAt(s.pos)) if (!s.isAuto(n.id)) current.add(n.id);
    }
    const st = s.status;
    for (let id = 0; id < st.length; id++) {
      const code = st[id] === PENDING && current.has(id) ? 4 : st[id];
      if (shown.current[id] === code) continue;
      shown.current[id] = code;
      for (const h of heads.current.get(id) ?? []) {
        h.classList.toggle('hit', code === HIT);
        h.classList.toggle('miss', code === MISSED);
        h.classList.toggle('now', code === 4);
      }
    }
  });

  const seekAt = (i: number, e: React.MouseEvent<SVGSVGElement>) => {
    const sys = systems[i];
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left + BAR_GAP * sys.layout.sp;
    const bars = score.measures.filter((m) => m.start >= sys.from - 1e-6 && m.start < sys.to - 1e-6);
    onSeek((bars.findLast((m) => sys.layout.xOf(m.start - sys.from) <= x) ?? bars[0]).start);
  };

  /** The bars being repeated, as far as they lie on a system. */
  const shade = ({ layout, from, to }: System) => {
    if (!loop || loop.end <= from + 1e-6 || loop.start >= to - 1e-6) return null;
    const left = loop.start > from + 1e-6 ? layout.xOf(loop.start - from) - BAR_GAP * layout.sp : 0;
    const right = loop.end < to - 1e-6 ? layout.xOf(loop.end - from) - BAR_GAP * layout.sp : width;
    return <rect className="loop-shade" x={left} y={layout.staves[0].top - 2 * layout.sp} width={right - left} height={layout.staves[layout.staves.length - 1].bottom - layout.staves[0].top + 4 * layout.sp} />;
  };

  return (
    <div ref={wrap} className="sheet paged" role="img" aria-label="Sheet music" style={{ ['--sp' as string]: systems[0]?.layout.sp ?? 8 }}>
      {systems.map((sys, i) => (
        <svg key={sys.from} className="sheet-music" width={width} height={sys.layout.height} onClick={(e) => seekAt(i, e)}>
          {shade(sys)}
          {music[i]}
        </svg>
      ))}
      <div ref={cursor} className="cursor" style={{ left: 0, top: 0 }} />
    </div>
  );
}
