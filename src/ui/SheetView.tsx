// Sheet music on one long grand staff that scrolls past a fixed cursor. Played notes
// take the hand's colour, missed ones turn red. Drag to scrub, click to jump to a bar.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { measureAt } from '../lib/music/parse';
import type { Hand } from '../lib/music/score';
import { GLYPHS } from '../lib/notation/glyphs';
import { layoutSheet, type Item } from '../lib/notation/layout';
import { HIT, MISSED, PENDING, type Loop, type PracticeSession } from '../lib/practice/session';
import { useFrame } from './frame';

interface Props {
  session: PracticeSession;
  height: number;
  showFingers: boolean;
  /** Hands the player is playing; the others are drawn lighter. */
  userHands: Hand[];
  loop: Loop | null;
  onSeek: (beat: number) => void;
  onScrub: (active: boolean) => void;
}

/** SVG elements for layout items; notes carry their id in data-n. */
export function renderItems(items: Item[], sp: number, autoIds: (id: number) => boolean, handOf: (id: number) => Hand): ReactNode[] {
  return items.map((it, i) => {
    switch (it.t) {
      case 'glyph': {
        const g = GLYPHS[it.name];
        const note = it.note;
        const cls = [it.cls, note !== undefined ? `nh h${handOf(note)}` : '', note !== undefined && autoIds(note) ? 'auto' : ''].join(' ').trim();
        return (
          <path
            key={i}
            d={g.d}
            className={cls || undefined}
            data-n={it.note}
            transform={`translate(${it.x.toFixed(2)} ${it.y.toFixed(2)}) scale(${(sp * (it.scale ?? 1)).toFixed(3)})`}
          />
        );
      }
      case 'line':
        return <line key={i} x1={it.x1} y1={it.y1} x2={it.x2} y2={it.y2} strokeWidth={it.w} className={it.cls ?? 'ln'} />;
      case 'beam':
        return <polygon key={i} className="beam" points={`${it.x1},${it.y1} ${it.x2},${it.y2} ${it.x2},${it.y2 + it.h} ${it.x1},${it.y1 + it.h}`} />;
      case 'tie': {
        const span = it.x2 - it.x1;
        const bow = Math.min(1.4 * sp, 0.12 * span + 0.5 * sp) * it.dir;
        const mid = (it.x1 + it.x2) / 2;
        const thick = 0.25 * sp * it.dir;
        const y2 = it.y2 ?? it.y;
        const top = it.cy ?? (it.y + y2) / 2 + bow * 2;
        const d = `M${it.x1} ${it.y}Q${mid} ${top} ${it.x2} ${y2}Q${mid} ${top - thick} ${it.x1} ${it.y}Z`;
        return <path key={i} className="tie" d={d} />;
      }
      case 'text':
        return (
          <text key={i} x={it.x} y={it.y} className={it.cls}>
            {it.text}
          </text>
        );
    }
  });
}

export function SheetView({ session, height, showFingers, userHands, loop, onSeek, onScrub }: Props) {
  const score = session.score;
  const layout = useMemo(() => layoutSheet(score, { height, showFingers }), [score, height, showFingers]);
  const userKey = userHands.join('');
  const isAuto = useMemo(() => {
    const set = new Set(userKey.split(''));
    return (id: number) => !set.has(score.notes[id].hand);
  }, [score, userKey]);
  const music = useMemo(() => renderItems(layout.items, layout.sp, isAuto, (id) => score.notes[id].hand), [layout, isAuto, score]);
  const header = useMemo(() => renderItems(layout.header, layout.sp, () => false, () => 'R'), [layout]);

  const wrap = useRef<HTMLDivElement>(null);
  const group = useRef<SVGGElement>(null);
  const head = useRef<SVGSVGElement>(null);
  const headShown = useRef(-1);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cursorX = Math.round(Math.max(layout.headerWidth + 3 * layout.sp, Math.min(width * 0.3, layout.headerWidth + 160)));

  // Noteheads by id, and the state each one is drawn in.
  const heads = useRef<Map<number, Element[]>>(new Map());
  const shown = useRef<Int8Array>(new Int8Array(0));
  useEffect(() => {
    const map = new Map<number, Element[]>();
    group.current?.querySelectorAll('[data-n]').forEach((el) => {
      const id = Number((el as SVGElement).dataset.n);
      map.set(id, [...(map.get(id) ?? []), el]);
    });
    heads.current = map;
    shown.current = new Int8Array(score.notes.length).fill(-1);
  }, [music, score]);

  useFrame(() => {
    const s = session;
    const tx = cursorX - (layout.x0 + s.pos * layout.pxPerBeat);
    group.current?.setAttribute('transform', `translate(${tx.toFixed(1)} 0)`);
    // The fixed clef header appears once the piece's own opening has scrolled under it.
    const opacity = Math.round(Math.max(0, Math.min(1, 1 - tx / layout.sp)) * 20) / 20;
    if (opacity !== headShown.current && head.current) {
      headShown.current = opacity;
      head.current.style.opacity = String(opacity);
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
      for (const el of heads.current.get(id) ?? []) {
        el.classList.toggle('hit', code === HIT);
        el.classList.toggle('miss', code === MISSED);
        el.classList.toggle('now', code === 4);
      }
    }
  });

  // Drag to scrub, click to jump to the bar under the pointer.
  const drag = useRef<{ x: number; pos: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, pos: session.pos, moved: false };
    wrap.current?.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 5) {
      d.moved = true;
      onScrub(true);
    }
    if (d.moved) onSeek(Math.max(0, Math.min(score.length, d.pos - dx / layout.pxPerBeat)));
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      onScrub(false);
      return;
    }
    const rect = wrap.current?.getBoundingClientRect();
    if (!rect) return;
    const beat = session.pos + (e.clientX - rect.left - cursorX) / layout.pxPerBeat;
    const m = score.measures[measureAt(score, Math.max(0, Math.min(score.length - 1e-6, beat)))];
    if (m) onSeek(m.start);
  };

  const first = layout.staves[0];
  const lastStaff = layout.staves[layout.staves.length - 1];
  const sysTop = first.top - 1.5 * layout.sp;
  const sysBottom = lastStaff.bottom + 1.5 * layout.sp;

  return (
    <div
      ref={wrap}
      className="sheet"
      style={{ height: layout.height, ['--sp' as string]: layout.sp }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="img"
      aria-label="Sheet music"
    >
      <svg className="sheet-music" width={layout.width} height={layout.height}>
        <g ref={group}>
          {loop && (
            <rect
              className="loop-shade"
              x={layout.x0 + loop.start * layout.pxPerBeat}
              y={sysTop}
              width={(loop.end - loop.start) * layout.pxPerBeat}
              height={sysBottom - sysTop}
              rx={6}
            />
          )}
          {music}
        </g>
      </svg>
      <svg ref={head} className="sheet-head" width={layout.headerWidth + 24} height={layout.height}>
        <defs>
          <linearGradient id="sheet-fade" x1="0" x2="1">
            <stop offset="0" className="fade-a" />
            <stop offset="1" className="fade-b" />
          </linearGradient>
        </defs>
        <rect className="head-bg" width={layout.headerWidth} height={layout.height} />
        <rect x={layout.headerWidth} width={24} height={layout.height} fill="url(#sheet-fade)" />
        {header}
      </svg>
      <div className="cursor" style={{ left: cursorX, top: sysTop, height: sysBottom - sysTop }} />
    </div>
  );
}
