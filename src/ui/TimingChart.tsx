// Each note's timing after a Play-mode run, along the piece: late above the line, early
// below it, on time inside the band. A table lists the same notes.
import { useState } from 'react';
import { measureAt } from '../lib/music/parse';
import type { Score } from '../lib/music/score';
import { spellingLabel } from '../lib/music/theory';
import type { NoteTiming, Windows } from '../lib/practice/session';

const W = 320;
const H = 132;
const LEFT = 54;
const RIGHT = 8;
const TOP = 8;
const BOTTOM = 22;

/** "on time" within the run's perfect window, else "35 ms early" or "80 ms late". */
function timingWord(ms: number, perfect: number): string {
  const abs = Math.round(Math.abs(ms));
  if (abs <= perfect) return 'on time';
  return ms < 0 ? `${abs} ms early` : `${abs} ms late`;
}

export function TimingChart({ timing, score, windows }: { timing: NoteTiming[]; score: Score; windows: Windows }) {
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  // Offsets beyond the widest timing window are drawn at its edge.
  const range = windows.ok;
  const { perfect } = windows;
  const len = score.length || 1;
  const x = (beat: number) => LEFT + (beat / len) * (W - LEFT - RIGHT);
  const y = (ms: number) => TOP + ((range - Math.max(-range, Math.min(range, ms))) / (2 * range)) * (H - TOP - BOTTOM);
  const barOf = (beat: number) => score.measures[measureAt(score, beat)]?.number ?? 1;
  const rows = timing.map((t) => {
    const n = score.notes[t.id];
    return { ...t, n, bar: barOf(n.start), label: spellingLabel(n.spelling) };
  });
  const early = timing.filter((t) => t.offsetMs < -perfect).length;
  const late = timing.filter((t) => t.offsetMs > perfect).length;
  const onTime = timing.length - early - late;
  const hands = new Set(rows.map((r) => r.n.hand));
  const shown = hover === null ? null : rows[hover];
  const bars = score.measures.filter((m) => m.number > 0);

  return (
    <div className="timing">
      <p className="timing-sum">
        <b>{onTime}</b> on time · <b>{early}</b> early · <b>{late}</b> late
      </p>
      {table ? (
        <div className="timing-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Bar</th>
                <th scope="col">Note</th>
                <th scope="col">Timing</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.bar}</td>
                  <td>{r.label}</td>
                  <td>{timingWord(r.offsetMs, perfect)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="timing-plot">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Timing of each note: ${onTime} on time, ${early} early, ${late} late`}>
            <rect className="timing-band" x={LEFT} width={W - LEFT - RIGHT} y={y(perfect)} height={y(-perfect) - y(perfect)} rx={4} />
            <line className="timing-zero" x1={LEFT} x2={W - RIGHT} y1={y(0)} y2={y(0)} />
            <text className="timing-axis" x={LEFT - 8} y={y(range) + 9} textAnchor="end">
              Late
            </text>
            <text className="timing-axis" x={LEFT - 8} y={y(0) + 3.5} textAnchor="end">
              On time
            </text>
            <text className="timing-axis" x={LEFT - 8} y={y(-range) - 2} textAnchor="end">
              Early
            </text>
            {bars.length > 0 && (
              <>
                <text className="timing-axis" x={x(bars[0].start)} y={H - 6}>
                  Bar {bars[0].number}
                </text>
                <text className="timing-axis" x={W - RIGHT} y={H - 6} textAnchor="end">
                  Bar {bars[bars.length - 1].number}
                </text>
              </>
            )}
            {rows.map((r) => (
              <circle key={r.id} className={`timing-dot h${r.n.hand}`} cx={x(r.n.start)} cy={y(r.offsetMs)} r={4} />
            ))}
            {rows.map((r, i) => (
              <circle
                key={`hit-${r.id}`}
                className="timing-hit"
                cx={x(r.n.start)}
                cy={y(r.offsetMs)}
                r={9}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover((h) => (h === i ? null : h))}
              />
            ))}
          </svg>
          {shown && (
            <span className="timing-tip" style={{ left: `${(x(shown.n.start) / W) * 100}%`, top: `${(y(shown.offsetMs) / H) * 100}%` }}>
              <b>{timingWord(shown.offsetMs, perfect)}</b>
              <span>
                Bar {shown.bar} · {shown.label}
              </span>
            </span>
          )}
        </div>
      )}
      <div className="timing-foot">
        {!table && hands.size > 1 && (
          <span className="timing-legend">
            <span>
              <i className="hR" /> Right hand
            </span>
            <span>
              <i className="hL" /> Left hand
            </span>
          </span>
        )}
        <button className="link-btn" onClick={() => setTable(!table)}>
          {table ? 'Show as chart' : 'Show as table'}
        </button>
      </div>
    </div>
  );
}
