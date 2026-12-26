// Where in the music the player is while they play, from the keys heard so far, to turn the
// page for them and to tell when they have come to the end. It only has to be right to a line
// or so: the recording is read in full after.
import type { Chord } from './follow';

/** What a key adds to a place: the next chord's, or one or two chords further on. */
const STEP = [1, 0.5, 0.2];
/** Another key of the same chord: as good as the next when struck with the last one, else less likely. */
const TOGETHER_MS = 110;
const SAME = { together: 1, later: 0.3 };
/** What a key that doesn't fit takes off, and what moving anywhere else costs, a little more the further. */
const NOISE = 0.6;
const JUMP = 2.5;
const FAR = 0.02;

export class Place {
  /** How well the keys so far fit with the player having come to each chord; 0 is before the first. */
  private fit: Float64Array;
  private at = 0;
  private last = -Infinity;
  /** The latest keys heard, as many as the last chord has and two at least. */
  private latest: number[] = [];

  constructor(private readonly chords: Chord[]) {
    this.fit = new Float64Array(chords.length + 1).fill(-Infinity);
    this.fit[0] = 0;
  }

  /** The beat of the chord played last. */
  get beat(): number {
    return this.chords[Math.max(0, this.at - 1)]?.beat ?? 0;
  }

  /**
   * Whether the player has come to the end: by the place, to the last chord or the one before
   * it, and a key of the last one was just heard. The key alone could be from a line before.
   */
  get ended(): boolean {
    const [before, last] = [this.chords.at(-2), this.chords.at(-1)];
    return !!last && this.beat >= (before ?? last).beat - 1e-6 && last.notes.some((n) => this.latest.includes(n.midi));
  }

  hear(midi: number, time: number) {
    this.latest = [...this.latest, midi].slice(-Math.max(2, this.chords.at(-1)?.notes.length ?? 0));
    const together = time - this.last < TOGETHER_MS;
    this.last = time;
    const old = this.fit;
    const now = new Float64Array(old.length).fill(-Infinity);
    const top = old[this.at];
    let best = 0;
    for (let i = 0; i < now.length; i++) {
      // A key that belongs nowhere here, or a wrong one in place of this chord.
      now[i] = Math.max(old[i], i ? old[i - 1] - 0.1 : -Infinity) - NOISE;
      if (i && this.chords[i - 1].notes.some((n) => n.midi === midi)) {
        STEP.forEach((gain, k) => {
          if (i - 1 - k >= 0) now[i] = Math.max(now[i], old[i - 1 - k] + (together ? gain / 2 : gain));
        });
        now[i] = Math.max(now[i], old[i] + (together ? SAME.together : SAME.later), top + STEP[0] - JUMP - FAR * Math.abs(i - this.at));
      }
      if (now[i] > now[best]) best = i;
    }
    this.fit = now;
    this.at = best;
  }
}
