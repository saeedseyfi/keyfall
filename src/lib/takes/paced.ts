// Where in the music the player is while they say the names or count aloud over it. A voice
// makes keys of its own and covers some of the piano's, so the keys heard can't be followed one
// by one, as Place does. But the player was counted in and keeps a beat. So this holds how likely
// they are to be at each quarter of a beat, moves that on with the time, allowing for a slower
// tempo, a stop or a step back, and weighs it by the keys heard and those that weren't.
// Tried on right hands of the library with spoken, sung and counted words over them.
import type { Chord } from './follow';

/** Places are this far apart, in beats. */
const STEP = 0.25;
/** In the time of a step the player goes on by two, by one or by none... */
const GO = { fast: 0.08, on: 0.75, slow: 0.17 };
/** ...or stops, stays stopped, or begins again anywhere. */
const STOP = 0.02;
const STOPPED = 0.95;
const JUMP = 0.002;
/** How likely a key is by the steps from where it is due, and how likely anywhere: the voice's. */
const DUE = [1, 0.7, 0.35];
const STRAY = 0.08;
/** How likely a chord is to go unheard, which is known this many steps after it. */
const MISSED = 0.5;
const LATE = 2;
/** The player is at the end once that is more likely than not. */
const SURE = 0.5;

export class Paced {
  /** How likely the player is to be going on from each step, and to have stopped there. */
  private going: Float64Array;
  private stopped: Float64Array;
  /** The keys due at each step, and the step of the last. */
  private due: Set<number>[];
  private last: number;
  /** When each key was last heard. */
  private heard = new Map<number, number>();
  private at = 0;
  private endedAt: number | null = null;

  /** Beats last `ms`, and the first falls at `now`, on the clock events use. */
  constructor(
    chords: Chord[],
    length: number,
    private readonly ms: number,
    private now: number,
  ) {
    const steps = Math.round(length / STEP) + 1;
    this.going = new Float64Array(steps);
    this.stopped = new Float64Array(steps);
    // They may come in late.
    this.going[0] = this.stopped[0] = 0.5;
    const stepOf = (beat: number) => Math.min(steps - 1, Math.round(beat / STEP));
    this.due = Array.from({ length: steps }, () => new Set());
    for (const c of chords) for (const n of c.notes) this.due[stepOf(c.beat)].add(n.midi);
    this.last = stepOf(chords.at(-1)?.beat ?? 0);
  }

  /** The beat the player is most likely at. */
  get beat(): number {
    return this.at * STEP;
  }

  /** For how long they have been at the last chord, or past it, in ms. */
  ended(now: number): number {
    return this.endedAt === null ? 0 : now - this.endedAt;
  }

  /** Moves on to `now`. */
  pass(now: number) {
    for (; now >= this.now + STEP * this.ms; this.now += STEP * this.ms) this.step();
  }

  hear(midi: number, time: number) {
    this.pass(time);
    // A key that is nowhere in the music is the voice's, or a slip.
    if (!this.due.some((d) => d.has(midi))) return;
    this.heard.set(midi, time);
    const near = (i: number) => Math.max(0, ...DUE.map((share, k) => (this.due[i - k]?.has(midi) || this.due[i + k]?.has(midi) ? share : 0)));
    // Nobody who has stopped plays one.
    this.weigh((i) => STRAY + near(i), STRAY);
  }

  private step() {
    const { going, stopped } = this;
    const end = going.length - 1;
    const on = new Float64Array(going.length);
    for (let i = 0; i <= end; i++) {
      const from = going[i] * (1 - STOP) + stopped[i] * (1 - STOPPED);
      stopped[i] = going[i] * STOP + stopped[i] * STOPPED;
      if (i === end) {
        on[i] += from;
        continue;
      }
      const next = this.passing(i + 1);
      on[i] += from * GO.slow;
      on[i + 1] += from * GO.on * next;
      on[Math.min(end, i + 2)] += from * GO.fast * next * this.passing(i + 2);
    }
    this.going = on.map((p) => p * (1 - JUMP) + JUMP / on.length);
    this.weigh(() => 1);
  }

  /** How likely it is to have come to step i, by whether the chord due a little before was heard. */
  private passing(i: number): number {
    const due = [...(this.due[i - LATE] ?? [])];
    const lately = this.now - 2 * LATE * STEP * this.ms;
    return !due.length || due.some((m) => (this.heard.get(m) ?? -Infinity) >= lately) ? 1 : MISSED;
  }

  private weigh(by: (i: number) => number, still = 1) {
    const { going, stopped } = this;
    const all = going.map((p, i) => (going[i] = p * by(i)) + (stopped[i] *= still));
    const sum = all.reduce((a, b) => a + b, 0);
    for (let i = 0; i < all.length; i++) {
      going[i] /= sum;
      stopped[i] /= sum;
    }
    this.at = all.indexOf(Math.max(...all));
    if (all.subarray(this.last).reduce((a, b) => a + b, 0) < SURE * sum) this.endedAt = null;
    else this.endedAt ??= this.now;
  }
}
