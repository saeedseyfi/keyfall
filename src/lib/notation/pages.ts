// Sheet music as a page: the piece broken into systems of whole bars, each laid out on its own.
import type { Score, ScoreNote } from '../music/score';

const EPS = 1e-6;

/** The bars from beat `from` to beat `to` as a score of their own, and the original id of each of its notes. A note held into the bars starts again at their beginning. */
export function sliceScore(score: Score, from: number, to: number): { score: Score; ids: number[] } {
  const kept = score.notes
    .filter((n) => n.start + n.dur > from + EPS && n.start < to - EPS)
    .map((n) => {
      const start = Math.max(n.start, from);
      return { note: { ...n, start: start - from, dur: Math.min(n.start + n.dur, to) - start }, id: n.id };
    })
    .sort((a, b) => a.note.start - b.note.start || a.note.midi - b.note.midi);
  const notes: ScoreNote[] = kept.map((k, i) => ({ ...k.note, id: i }));
  const inside = (start: number) => start >= from - EPS && start < to - EPS;
  return {
    score: {
      ...score,
      notes,
      rests: score.rests.filter((r) => inside(r.start)).map((r) => ({ ...r, start: r.start - from })),
      measures: score.measures.filter((m) => inside(m.start)).map((m, index) => ({ ...m, index, start: m.start - from })),
      pickup: from < EPS ? score.pickup : 0,
      length: to - from,
      // Marks keep their places in the list, which notes refer to; those outside the bars come out empty.
      marks: score.marks.map((mk) => {
        if (mk.t === 'dyn') return { ...mk, at: inside(mk.at) ? mk.at - from : -1 };
        const a = Math.max(mk.from, from);
        const b = Math.min(mk.to, to);
        return b > a + EPS || (mk.t === 'slur' && b >= a - EPS && inside(a)) ? { ...mk, from: a - from, to: b - from } : { ...mk, from: 0, to: -1 };
      }),
    },
    ids: kept.map((k) => k.id),
  };
}

/** Breaks a piece into systems of whole bars that fit `width` at the given spacing, after a header `x0` wide and a margin. */
export function systemsOf(score: Score, x0: number, pxPerBeat: number, width: number, margin: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let from = 0;
  let used = x0;
  for (const m of score.measures) {
    const w = m.length * pxPerBeat;
    if (m.start > from + EPS && used + w + margin > width) {
      out.push({ from, to: m.start });
      from = m.start;
      used = x0;
    }
    used += w;
  }
  out.push({ from, to: score.length });
  return out;
}
