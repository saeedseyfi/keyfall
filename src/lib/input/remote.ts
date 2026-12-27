// The piano as the button that goes on, for hands that are on the keys: a key pressed on its
// own goes on. Among others it is playing, which holds everything until it stops. Through the
// microphone somebody talking makes clear keys too, so only those known to be the piano's
// (`input.onPress`) go on or hold anything; the others are sounds that break the quiet.
import type { NoteEvent, Press } from './hub';

/** Keys heard this soon after the first are one press: a chord, or a key and its partials. */
const PRESS_MS = 150;
/** Quiet before a press on its own, and after it. */
const BEFORE_MS = 1000;
export const AFTER_MS = 500;
/** The player has stopped playing once nothing was heard for this long. */
const STOPPED_MS = 1500;
/** What ends as a screen opens is still being played. */
const OPENING_MS = 700;

export class Remote {
  private first = -Infinity;
  private last = -Infinity;
  /** The press being looked at began after enough quiet, and nothing has followed it. */
  private alone = false;
  /** It is known to be a key. */
  private known = false;
  /** When the last key known to be one went down. */
  private played = -Infinity;

  /** `opened` is when the screen it stands for was shown, `after` the quiet it waits for after a press. */
  constructor(
    private readonly opened: number,
    private readonly after = AFTER_MS,
  ) {}

  hear(e: Pick<NoteEvent, 'on' | 'source' | 'clear' | 'time'>) {
    if (!e.on || (e.source === 'mic' && !e.clear)) return;
    if (e.time - this.first > PRESS_MS) {
      this.alone = e.time - this.last >= BEFORE_MS && e.time >= this.opened + OPENING_MS;
      this.known = false;
      this.first = e.time;
    }
    // The microphone may tell of a key of a chord after one struck later.
    this.last = Math.max(this.last, e.time);
  }

  /** A key heard before is known to be the piano's. */
  press({ time }: Pick<Press, 'time'>) {
    this.played = Math.max(this.played, time);
    if (time >= this.first && time - this.first <= PRESS_MS) this.known = true;
  }

  /** Whether a key was pressed on its own: true once for each. */
  pressed(now: number): boolean {
    if (!this.alone || !this.known || now - this.first < this.after) return false;
    this.alone = false;
    return true;
  }

  /** How much of the quiet after a press has passed, from 0 to 1, to show that it was heard. */
  passed(now: number): number {
    return this.alone && this.known ? Math.max(0, Math.min(1, (now - this.first) / this.after)) : 0;
  }

  /** Whether the player is playing something, so that nothing should go on over it. */
  busy(now: number): boolean {
    return now - this.played < STOPPED_MS;
  }
}
