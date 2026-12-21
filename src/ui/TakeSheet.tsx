// The music as a page to play from, without a cursor or colours, and the same page after a
// take: what was missed or played wrong, where the player stopped or went back, and a cursor
// that follows the recording.
import { useEffect, useMemo, useRef } from 'react';
import { keyName } from '../lib/music/theory';
import type { Score } from '../lib/music/score';
import type { Reading } from '../lib/takes/judge';
import type { StaffLayout } from '../lib/notation/layout';
import { renderItems } from './SheetView';
import { systemsFor, useWidth, type System } from './systems';

interface Props {
  score: Score;
  showFingers: boolean;
  /** Writes each note's name by the staff, for players who can't read it yet. */
  letters?: boolean;
  reading?: Reading;
  /** While it returns a beat, the cursor stands there. */
  beat?: () => number | null;
  label: string;
}

/** Room above and below each system for names and marks, in staff spaces. */
const LANE = 1.6;

export function TakeSheet({ score, showFingers, letters = false, reading, beat, label }: Props) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const cursor = useRef<HTMLDivElement>(null);
  const lane = letters || reading ? LANE : 0;
  const systems = useMemo(() => {
    const sp = systemsFor(score, width, showFingers)[0]?.layout.sp ?? 0;
    return systemsFor(score, width, showFingers, lane * sp);
  }, [score, width, showFingers, lane]);
  const verdicts = useMemo(() => new Map(reading?.notes.map((n) => [n.id, n])), [reading]);

  // The cursor follows the recording from one system to the next.
  const at = useRef(beat);
  at.current = beat;
  const following = !!beat;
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
        const { staves, sp, x0, pxPerBeat } = sys.layout;
        const top = sys.top + staves[0].top - 1.5 * sp;
        el.style.transform = `translate(${(x0 + (Math.min(b, sys.to) - sys.from) * pxPerBeat).toFixed(1)}px, ${top.toFixed(1)}px)`;
        el.style.height = `${sys.top + staves[staves.length - 1].bottom + 1.5 * sp - top}px`;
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
  }, [following, systems]);

  return (
    <div ref={wrap} className="take-sheet sheet" role="img" aria-label={label} style={{ ['--sp' as string]: systems[0]?.layout.sp ?? 8 }}>
      {systems.map((sys) => {
        const { sp, height } = sys.layout;
        const pad = lane * sp;
        const music = renderItems(sys.items, sp, () => false, (id) => score.notes[id].hand);
        return (
          <svg key={sys.from} className="sheet-music" width={width} height={height + 2 * pad} viewBox={`0 ${-pad} ${width} ${height + 2 * pad}`}>
            {music}
            {letters && <Names sys={sys} score={score} />}
            {reading && <Marks sys={sys} score={score} reading={reading} verdicts={verdicts} />}
          </svg>
        );
      })}
      {beat && <div ref={cursor} className="cursor" />}
    </div>
  );
}

const inside = (sys: System, beat: number) => beat >= sys.from - 1e-6 && beat < sys.to - 1e-6;
const xOf = (sys: System, beat: number) => sys.layout.x0 + (beat - sys.from) * sys.layout.pxPerBeat;
/** Marks for the left hand of a grand staff go below it, the rest above. */
const below = (sys: System, staff: StaffLayout) => sys.layout.staves.length > 1 && staff.hand === 'L';

/** The height of a lane beside a staff, clear of the notes on ledger lines. */
function laneY(sys: System, score: Score, staff: StaffLayout, under: boolean): number {
  const { sp } = sys.layout;
  const heads = sys.items.flatMap((it) => (it.t === 'glyph' && it.note !== undefined && score.notes[it.note].hand === staff.hand ? [it.y] : []));
  return under ? Math.max(staff.bottom, ...heads) + 2.6 * sp : Math.min(staff.top, ...heads) - 1.5 * sp;
}

function Names({ sys, score }: { sys: System; score: Score }) {
  return (
    <>
      {sys.layout.staves.map((staff) => {
        const y = laneY(sys, score, staff, true);
        return score.notes
          .filter((n) => n.hand === staff.hand && inside(sys, n.start))
          .map((n) => (
            <text key={n.id} className="note-name" x={xOf(sys, n.start) + 0.6 * sys.layout.sp} y={y}>
              {keyName(n.midi, 'letters', score.keyFifths)}
            </text>
          ));
      })}
    </>
  );
}

function Marks({ sys, score, reading, verdicts }: { sys: System; score: Score; reading: Reading; verdicts: Map<number, Reading['notes'][number]> }) {
  const { sp, staves } = sys.layout;
  const heads = new Map(sys.items.flatMap((it) => (it.t === 'glyph' && it.note !== undefined && it.name.startsWith('notehead') ? [[it.note, it] as const] : [])));
  const top = laneY(sys, score, staves[0], false);
  return (
    <>
      {staves.map((staff) => {
        const y = laneY(sys, score, staff, below(sys, staff));
        return score.notes
          .filter((n) => n.hand === staff.hand && inside(sys, n.start))
          .map((n) => {
            const v = verdicts.get(n.id);
            const head = heads.get(n.id);
            if (!head || !v || v.verdict === 'right' || v.verdict === 'unsure') return null;
            const x = head.x + 0.6 * sp;
            return (
              <g key={n.id} className="slip">
                <circle cx={x} cy={head.y} r={1.05 * sp} />
                <text x={x} y={y}>
                  {v.verdict === 'wrong' ? keyName(v.played!, 'letters', score.keyFifths) : '×'}
                </text>
              </g>
            );
          });
      })}
      {[...reading.stops.map((s) => ({ beat: s.beat, text: 'stop' })), ...reading.restarts.map((r) => ({ beat: r.from, text: 'back' }))]
        .filter((b) => inside(sys, b.beat))
        .map((b, i) => (
          <g key={`b${i}`} className="break">
            <line x1={xOf(sys, b.beat) - 0.7 * sp} x2={xOf(sys, b.beat) - 0.7 * sp} y1={staves[0].top - sp} y2={staves[staves.length - 1].bottom + sp} />
            <text x={xOf(sys, b.beat) - 0.7 * sp} y={top - 1.7 * sp}>
              {b.text}
            </text>
          </g>
        ))}
    </>
  );
}
