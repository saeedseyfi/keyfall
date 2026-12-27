// The music as a page to play from, without a cursor or colours, and the same page after a
// take: what was missed or played wrong, what came early or late, where the player stopped or
// went back, and a cursor that follows the recording.
import { useEffect, useMemo, useRef, useState } from 'react';
import { noteName } from '../lib/names';
import type { Score, ScoreNote } from '../lib/music/score';
import type { Reading } from '../lib/takes/judge';
import { BAR_GAP, layoutSheet, type StaffLayout } from '../lib/notation/layout';
import { renderItems } from './SheetView';
import { keepInView, oneLine, systemsFor, useSize, type System } from './systems';

interface Props {
  score: Score;
  showFingers: boolean;
  /** Writes each note's name by the staff, for players who can't read it yet. */
  letters?: boolean;
  /** With letters, only the names of the notes up to this beat show yet. */
  upTo?: number;
  reading?: Reading;
  /** While it returns a beat, the cursor stands there. */
  beat?: () => number | null;
  /** While it returns a beat, the page scrolls to keep it in view, without a cursor. */
  place?: () => number | null;
  label: string;
}

/** Room above and below each system for names and marks, in staff spaces, and more for arrows over the names. */
const LANE = 1.6;
const ARROWS = 1.6;
/** The sheet's own padding, above and below, in pixels. */
const PADDING = 16;

export function TakeSheet({ score, showFingers, letters = false, upTo = Infinity, reading, beat, place, label }: Props) {
  const [wrap, { width }] = useSize<HTMLDivElement>();
  const [page, setPage] = useState(0);
  const cursor = useRef<HTMLDivElement>(null);
  const crowded = !!reading?.rhythm?.off.length && reading.notes.some((n) => n.verdict === 'wrong');
  const lane = letters || reading ? LANE + (crowded ? ARROWS : 0) : 0;
  // The music fits the page it stands on, or in a report about a screen.
  useEffect(() => {
    const on = place && wrap.current?.parentElement;
    if (!on) return setPage(0.75 * window.innerHeight);
    const ro = new ResizeObserver(() => setPage(on.clientHeight - PADDING));
    ro.observe(on);
    return () => ro.disconnect();
  }, [place, wrap]);
  const systems = useMemo(() => (page ? systemsFor(score, width, page, showFingers, lane) : []), [score, width, page, showFingers, lane]);
  const slides = !!place && oneLine(systems, page);
  const verdicts = useMemo(() => new Map(reading?.notes.map((n) => [n.id, n])), [reading]);

  // The page turns itself as the player moves on.
  useEffect(() => {
    if (!place || slides) return;
    let shown = -1;
    const timer = window.setInterval(() => {
      const b = place();
      const on = wrap.current?.parentElement;
      if (b === null || !on || !systems.length) return;
      const i = systems.findIndex((s) => b < s.to - 1e-6);
      if (i === shown || i < 0) return;
      shown = i;
      keepInView(on, systems, i, PADDING / 2);
    }, 100);
    return () => window.clearInterval(timer);
  }, [place, slides, systems, wrap]);

  // The cursor follows the recording from one system to the next.
  const at = useRef(beat);
  at.current = beat;
  const following = !!beat && !slides;
  useEffect(() => {
    if (!following) return;
    let raf = 0;
    let shown = -1;
    const tick = () => {
      const b = at.current?.() ?? null;
      const el = cursor.current;
      const i = b === null ? -1 : systems.findIndex((s) => b < s.to - 1e-6);
      const sys = systems[i < 0 ? systems.length - 1 : i];
      if (el && sys && b !== null) {
        const { staves, sp, xOf: placeOf } = sys.layout;
        // Where the staff is drawn, under the sheet's own padding and the lane above the music.
        const from = PADDING / 2 + sys.top + lane * sp;
        const top = from + staves[0].top - 1.5 * sp;
        el.style.transform = `translate(${placeOf(Math.min(b, sys.to) - sys.from).toFixed(1)}px, ${top.toFixed(1)}px)`;
        el.style.height = `${from + staves[staves.length - 1].bottom + 1.5 * sp - top}px`;
        if (i !== shown) {
          shown = i;
          el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
      if (el) el.style.visibility = b === null ? 'hidden' : 'visible';
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [following, systems, lane]);

  return (
    <div ref={wrap} className="take-sheet sheet" role="img" aria-label={label} style={{ ['--sp' as string]: systems[0]?.layout.sp ?? 8 }}>
      {slides && <Line score={score} showFingers={showFingers} letters={letters} upTo={upTo} page={page} lane={lane} beat={beat} place={place} />}
      {(slides ? [] : systems).map((sys) => {
        const { sp, height } = sys.layout;
        const pad = lane * sp;
        const music = renderItems(sys.items, sp, () => false, (id) => score.notes[id].hand);
        return (
          <svg key={sys.from} className="sheet-music" width={width} height={height + 2 * pad} viewBox={`0 ${-pad} ${width} ${height + 2 * pad}`}>
            {music}
            {letters && <Names sys={sys} score={score} upTo={upTo} />}
            {reading && <Marks sys={sys} score={score} reading={reading} verdicts={verdicts} top={-pad} />}
          </svg>
        );
      })}
      {beat && !slides && <div ref={cursor} className="cursor" />}
    </div>
  );
}

type LineProps = Pick<Props, 'score' | 'showFingers' | 'upTo' | 'beat' | 'place'> & { letters: boolean; page: number; lane: number };

/** The piece as one line that slides past, so that the bars to come are always in view. */
function Line({ score, showFingers, letters, upTo = Infinity, page, lane, beat, place }: LineProps) {
  const [wrap, { width }] = useSize<HTMLDivElement>();
  const music = useRef<SVGSVGElement>(null);
  const head = useRef<SVGSVGElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const layout = useMemo(() => layoutSheet(score, { height: Math.min(260, page - 2 * lane * 13), showFingers }), [score, page, lane, showFingers]);
  const { sp, height, staves } = layout;
  const pad = lane * sp;
  const cursorX = Math.round(Math.max(layout.headerWidth + 3 * sp, Math.min(width * 0.3, layout.headerWidth + 160)));
  const at = useRef({ beat, place });
  at.current = { beat, place };
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const b = at.current.beat?.() ?? null;
      const x = cursorX - layout.xOf(Math.min(b ?? at.current.place?.() ?? 0, score.length));
      if (music.current) music.current.style.transform = `translateX(${x.toFixed(1)}px)`;
      // The clef stays once the piece's own has slid under it.
      if (head.current) head.current.style.opacity = String(Math.max(0, Math.min(1, 1 - x / sp)));
      if (cursor.current) cursor.current.style.visibility = b === null ? 'hidden' : 'visible';
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [layout, score, cursorX, sp]);

  const sys: System = { from: 0, to: score.length, layout, items: layout.items, top: 0, room: height + 2 * pad };
  const top = pad + staves[0].top - 1.5 * sp;
  return (
    <div ref={wrap} className="one-line" style={{ ['--sp' as string]: sp }}>
      {/* Without a cursor the place moves in steps, which are smoothed. */}
      <svg ref={music} className={`sheet-music ${beat ? '' : 'smooth'}`} width={layout.width} height={height + 2 * pad} viewBox={`0 ${-pad} ${layout.width} ${height + 2 * pad}`}>
        {renderItems(layout.items, sp, () => false, (id) => score.notes[id].hand)}
        {letters && <Names sys={sys} score={score} upTo={upTo} />}
      </svg>
      <svg ref={head} className="sheet-head" width={layout.headerWidth + 24} height={height + 2 * pad} viewBox={`0 ${-pad} ${layout.headerWidth + 24} ${height + 2 * pad}`}>
        <defs>
          <linearGradient id="line-fade" x1="0" x2="1">
            <stop offset="0" className="fade-a" />
            <stop offset="1" className="fade-b" />
          </linearGradient>
        </defs>
        <rect className="head-bg" y={-pad} width={layout.headerWidth} height={height + 2 * pad} />
        <rect x={layout.headerWidth} y={-pad} width={24} height={height + 2 * pad} fill="url(#line-fade)" />
        {renderItems(layout.header, sp, () => false, () => 'R')}
      </svg>
      {beat && <div ref={cursor} className="cursor" style={{ left: cursorX, top, height: staves[staves.length - 1].bottom + pad + 1.5 * sp - top }} />}
    </div>
  );
}

const inside = (sys: System, beat: number) => beat >= sys.from - 1e-6 && beat < sys.to - 1e-6;
const xOf = (sys: System, beat: number) => sys.layout.xOf(beat - sys.from);

/** Just under a staff's notes, clear of those on ledger lines. */
function under(sys: System, score: Score, staff: StaffLayout): number {
  const { sp } = sys.layout;
  const heads = sys.items.flatMap((it) => (it.t === 'glyph' && it.note !== undefined && score.notes[it.note].hand === staff.hand ? [it.y] : []));
  return Math.max(staff.bottom, ...heads) + 2.6 * sp;
}

function Names({ sys, score, upTo }: { sys: System; score: Score; upTo: number }) {
  return (
    <>
      {sys.layout.staves.map((staff) => {
        const y = under(sys, score, staff);
        return score.notes
          .filter((n) => n.hand === staff.hand && inside(sys, n.start) && n.start <= upTo)
          .map((n) => (
            <text key={n.id} className="note-name" x={xOf(sys, n.start)} y={y}>
              {noteName(n.midi, score.keyFifths)}
            </text>
          ));
      })}
    </>
  );
}

function Marks({ sys, score, reading, verdicts, top }: { sys: System; score: Score; reading: Reading; verdicts: Map<number, Reading['notes'][number]>; top: number }) {
  const { sp, staves, height } = sys.layout;
  const heads = new Map(sys.items.flatMap((it) => (it.t === 'glyph' && it.note !== undefined && it.name.startsWith('notehead') ? [[it.note, it] as const] : [])));
  // The lanes: above everything, bar numbers too, and below everything.
  const above = -0.3 * sp;
  const below = height + 1.1 * sp;
  const place = (n: ScoreNote) => {
    const head = heads.get(n.id);
    return head && { x: head.x + 0.6 * sp, y: head.y };
  };
  return (
    <>
      {reading.rhythm?.off
        .filter((o) => inside(sys, o.to))
        .map((o) => {
          const x = score.notes.filter((n) => Math.abs(n.start - o.to) < 1e-6).map(place).find((p) => p)?.x;
          if (x === undefined) return null;
          // Points left over a note that came early, and right over a late one.
          const way = (o.took < o.to - o.from ? -1 : 1) * sp;
          const [tip, y] = [x + 0.9 * way, top + 0.8 * sp];
          return <path key={o.from} className="timing" d={`M${x - 0.9 * way} ${y}H${tip}M${tip - 0.6 * way} ${y - 0.6 * sp}L${tip} ${y}L${tip - 0.6 * way} ${y + 0.6 * sp}`} />;
        })}
      {staves.map((staff) => {
        const y = staves.length > 1 && staff.hand === 'L' ? below : above;
        return score.notes
          .filter((n) => n.hand === staff.hand && inside(sys, n.start))
          .map((n) => {
            const v = verdicts.get(n.id);
            const at = place(n);
            if (!at || !v || v.verdict === 'right' || v.verdict === 'unsure') return null;
            return (
              <g key={n.id} className="slip">
                <circle cx={at.x} cy={at.y} r={1.05 * sp} />
                {v.verdict === 'wrong' && (
                  <text x={at.x} y={y}>
                    {noteName(v.played!, score.keyFifths)}
                  </text>
                )}
              </g>
            );
          });
      })}
      {[...reading.stops.map((s) => ({ beat: s.beat, text: 'stop' })), ...reading.restarts.map((r) => ({ beat: r.from, text: 'back' }))]
        .filter((b) => inside(sys, b.beat))
        .map((b, i) => {
          const x = xOf(sys, b.beat) - BAR_GAP * sp;
          return (
            <g key={`b${i}`} className="break">
              <line x1={x} x2={x} y1={staves[0].top - sp} y2={below} />
              <text x={x - 0.4 * sp} y={below}>
                {b.text}
              </text>
            </g>
          );
        })}
    </>
  );
}
