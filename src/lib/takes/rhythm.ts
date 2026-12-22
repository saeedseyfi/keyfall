// Judges the rhythm of a take: whether each step of the music, from one chord to the next,
// took as long as it is written beside the steps around it. A learner's tempo drifts, so this
// follows the player's own beat and not a metronome.
import type { Tally } from '../practice/touch';

/** The way from one chord to the next one played: the beats they stand on, and the seconds it took. */
export interface Step {
  from: number;
  to: number;
  seconds: number;
  /** Whether a note struck at its start is written to last just as long, or to end before it, with a rest; null when neither. */
  written: 'note' | 'rest' | null;
}

/** A step that ended too early or too late: `took` is the beats it lasted at the tempo kept there. */
export interface Off {
  from: number;
  to: number;
  took: number;
}

/** A length that came out wrong nearly every time: misread, rather than a hesitation. `at` is the beat the first of them stands on. */
export interface Misread {
  beats: number;
  written: 'note' | 'rest';
  long: boolean;
  at: number;
}

/** The steps judged and those in time. */
export interface Rhythm extends Tally {
  /** The steps out of time, in score order. */
  off: Off[];
  misread?: Misread;
}

/** How far a step may be out: this share of its length, up to this many beats, and at least this many seconds. */
const SLACK = 0.3;
const SLACK_BEATS = 0.7;
const SLACK_S = 0.12;
/** The tempo around a step is taken over this many beats either side, and drifts no further than this from the whole take's. */
const AROUND = 8;
const DRIFT = 1.25;
/** Fewest steps to judge a rhythm by. */
const ENOUGH = 3;
/** A length is misread when at least two of it, and this share of them, are out one way. A player also lingers to get ready for what comes next, so too long means typically by this much. */
const MISREAD = { share: 2 / 3, long: 1.4 };
/** What a beat twice as fast or twice as slow as the one asked for weighs, against the share of the steps it puts out of time: learners play slower than asked, seldom faster. */
const ASKED = { faster: 1, slower: 0.5 };

const EPS = 1e-6;
const beatsOf = (s: Pick<Step, 'from' | 'to'>) => s.to - s.from;

/** Typical seconds a beat, each step weighing as much as its beats: a run of quick notes doesn't set the tempo alone. */
function typicalBeat(steps: readonly Step[]): number | null {
  const sorted = steps.map((s) => ({ beat: s.seconds / beatsOf(s), weight: beatsOf(s) })).sort((a, b) => a.beat - b.beat);
  let left = sorted.reduce((sum, s) => sum + s.weight, 0) / 2;
  for (const s of sorted) if ((left -= s.weight) <= EPS) return s.beat;
  return null;
}

/** Whether a step ended too early (-1) or too late (1) for a beat of `beat` seconds, or in time (0). */
function outOfTime(step: Step, beat: number): -1 | 0 | 1 {
  const beats = beatsOf(step);
  const over = step.seconds / beat - beats;
  if (Math.abs(over) <= Math.max(SLACK_S / beat, Math.min(SLACK * beats, SLACK_BEATS))) return 0;
  return over < 0 ? -1 : 1;
}

function byLength<T>(items: readonly T[], stepOf: (item: T) => Step): T[][] {
  const lengths = new Map<string, T[]>();
  for (const item of items) {
    const s = stepOf(item);
    const key = `${beatsOf(s).toFixed(3)} ${s.written}`;
    lengths.set(key, [...(lengths.get(key) ?? []), item]);
  }
  return [...lengths.values()];
}

/**
 * The beat of a take in seconds, or null with too few steps to tell. Where a length is misread,
 * its notes and the others each keep a beat of their own: then the beat is the one more of the
 * steps are in time with, unless the other is much nearer the one asked for.
 */
export function beatOf(steps: readonly Step[], asked: number): number | null {
  const typical = typicalBeat(steps);
  if (steps.length < ENOUGH || !typical) return null;
  const cost = (beat: number) => {
    const slower = Math.log2(beat / asked);
    return steps.filter((s) => outOfTime(s, beat)).length / steps.length + (slower > 0 ? ASKED.slower * slower : -ASKED.faster * slower);
  };
  const others = byLength(steps, (s) => s)
    .map((all) => typicalBeat(all)!)
    .filter((beat) => Math.max(beat / typical, typical / beat) > DRIFT);
  return [typical, ...others].reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

/**
 * `steps` in the order played, without stops and goings back, and the take's `beat` in seconds.
 * From the beat `closing` on the music may slow down to its end.
 */
export function judgeRhythm(steps: readonly Step[], beat: number, closing = Infinity): Rhythm {
  let played = 0;
  const middles = steps.map((s) => (played += beatsOf(s)) - beatsOf(s) / 2);
  // Each step by its best try, as the notes are.
  const best = new Map<string, { step: Step; took: number; out: -1 | 0 | 1 }>();
  steps.forEach((step, k) => {
    const near = steps.filter((_, j) => j !== k && Math.abs(middles[j] - middles[k]) <= AROUND);
    const here = Math.min(beat * DRIFT, Math.max(beat / DRIFT, typicalBeat(near) ?? beat));
    const out = outOfTime(step, here);
    const key = `${step.from} ${step.to}`;
    if (!best.has(key) || !out) best.set(key, { step, took: step.seconds / here, out });
  });
  const judged = [...best.values()].sort((a, b) => a.step.from - b.step.from);
  const slowing = ({ step, out }: (typeof judged)[number]) => out > 0 && step.to > closing + EPS;

  const [misread] = byLength(
    judged.filter((j) => j.step.written),
    (j) => j.step,
  )
    .map((all) => {
      const beats = beatsOf(all[0].step);
      const ratios = all.map((j) => j.took / beats).sort((a, b) => a - b);
      const ratio = ratios[ratios.length >> 1];
      const out = all.filter((j) => j.out === (ratio > 1 ? 1 : -1));
      return { beats, ratio, out, share: out.length / all.length };
    })
    .filter((l) => l.out.length >= 2 && l.share >= MISREAD.share && (l.ratio < 1 || l.ratio >= MISREAD.long) && !l.out.every(slowing))
    .sort((a, b) => b.out.length - a.out.length || b.beats - a.beats);

  const off = judged.filter((j) => j.out && !slowing(j));
  return {
    right: judged.length - off.length,
    total: judged.length,
    off: off.map(({ step, took }) => ({ from: step.from, to: step.to, took })),
    ...(misread ? { misread: { beats: misread.beats, written: misread.out[0].step.written!, long: misread.ratio > 1, at: misread.out[0].step.from } } : {}),
  };
}
