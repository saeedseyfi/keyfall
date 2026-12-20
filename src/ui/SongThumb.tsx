// A small piano-roll picture of a song's opening bars, used on song cards.
import { useMemo } from 'react';
import { scoreOf } from '../lib/music/parse';
import type { SongDef } from '../lib/music/score';

const W = 120;
const H = 44;

export function SongThumb({ def }: { def: SongDef }) {
  const bars = useMemo(() => {
    const score = scoreOf(def);
    const end = Math.min(score.length, score.measureBeats * 4 + score.pickup);
    const notes = score.notes.filter((n) => n.start < end);
    const lo = Math.min(...notes.map((n) => n.midi)) - 1;
    const hi = Math.max(...notes.map((n) => n.midi)) + 1;
    const rowH = Math.min(5, H / (hi - lo + 1));
    const top = (H - rowH * (hi - lo + 1)) / 2;
    return notes.map((n) => ({
      x: (n.start / end) * W,
      w: Math.max(2, (Math.min(n.dur, end - n.start) / end) * W - 1.5),
      y: top + (hi - n.midi) * rowH,
      h: Math.max(2, rowH - 1),
      hand: n.hand,
    }));
  }, [def]);
  return (
    <svg className="thumb" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {bars.map((b, i) => (
        <rect key={i} className={`thumb-${b.hand}`} x={b.x} y={b.y} width={b.w} height={b.h} rx={Math.min(1.5, b.h / 2)} />
      ))}
    </svg>
  );
}
