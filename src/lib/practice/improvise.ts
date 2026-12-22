// Judging music made up over a steady accompaniment: whether the player kept going through
// every bar, stayed in the position and, for an answer, came home at the end.

export interface Improvised {
  /** Bars with at least one note started in them, of `total`. */
  bars: number;
  total: number;
  /** Notes in the position, of `notes`. */
  inPosition: number;
  notes: number;
  /** Whether the last note was the home note, or null when the step doesn't ask. */
  home: boolean | null;
  /** 0 to 1, for the stars. */
  share: number;
}

export interface ImproviseWindow {
  /** performance.now() time of the first beat the player fills. */
  start: number;
  msPerBeat: number;
  bars: number;
  beatsPerBar: number;
  /** Pitch classes of the position. */
  allowed: ReadonlySet<number>;
  /** Pitch class of the home note, for an answer. */
  home?: number;
}

/**
 * Whether a key the microphone heard counts as the player's, in a position starting on `position[0]`.
 * It hears the app's chords as well, which sound an octave above the position: their partials lie
 * higher still, and what a triad there suggests lies two octaves below it. A key off the position has
 * to be a sure one.
 */
export function heardByMic(position: readonly number[], midi: number, sure: boolean): boolean {
  const near = midi >= position[0] - 5 && midi <= position[0] + 10;
  return near && (sure || position.some((m) => m % 12 === midi % 12));
}

/** A note up to a quarter of a beat early counts for the bar it leads into. */
const EARLY = 0.25;

export function judgeImprovisation(played: readonly { midi: number; time: number }[], w: ImproviseWindow): Improvised {
  const barMs = w.msPerBeat * w.beatsPerBar;
  const early = w.msPerBeat * EARLY;
  const notes = played.filter((n) => n.time >= w.start - early && n.time < w.start + w.bars * barMs - early);
  const bars = new Set(notes.map((n) => Math.floor((n.time - w.start + early) / barMs)));
  const inPosition = notes.filter((n) => w.allowed.has(n.midi % 12)).length;
  const last = notes.at(-1);
  const home = w.home === undefined ? null : last !== undefined && last.midi % 12 === w.home;
  const kept = bars.size / w.bars;
  const stayed = notes.length ? inPosition / notes.length : 0;
  return { bars: bars.size, total: w.bars, inPosition, notes: notes.length, home, share: Math.min(kept, stayed) * (home === false ? 0.6 : 1) };
}
