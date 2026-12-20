// Computer keyboard as a two-octave piano, laid out like a music tracker:
// the bottom letter row is one octave (Z = C), the top letter row the next (Q = C),
// with the black keys on the row above each.
import { input } from './hub';

const LOWER: [string, number, string][] = [
  ['KeyZ', 0, 'Z'],
  ['KeyS', 1, 'S'],
  ['KeyX', 2, 'X'],
  ['KeyD', 3, 'D'],
  ['KeyC', 4, 'C'],
  ['KeyV', 5, 'V'],
  ['KeyG', 6, 'G'],
  ['KeyB', 7, 'B'],
  ['KeyH', 8, 'H'],
  ['KeyN', 9, 'N'],
  ['KeyJ', 10, 'J'],
  ['KeyM', 11, 'M'],
  ['Comma', 12, ','],
  ['KeyL', 13, 'L'],
  ['Period', 14, '.'],
  ['Semicolon', 15, ';'],
  ['Slash', 16, '/'],
];

const UPPER: [string, number, string][] = [
  ['KeyQ', 12, 'Q'],
  ['Digit2', 13, '2'],
  ['KeyW', 14, 'W'],
  ['Digit3', 15, '3'],
  ['KeyE', 16, 'E'],
  ['KeyR', 17, 'R'],
  ['Digit5', 18, '5'],
  ['KeyT', 19, 'T'],
  ['Digit6', 20, '6'],
  ['KeyY', 21, 'Y'],
  ['Digit7', 22, '7'],
  ['KeyU', 23, 'U'],
  ['KeyI', 24, 'I'],
  ['Digit9', 25, '9'],
  ['KeyO', 26, 'O'],
  ['Digit0', 27, '0'],
  ['KeyP', 28, 'P'],
  ['BracketLeft', 29, '['],
  ['Equal', 30, '='],
  ['BracketRight', 31, ']'],
];

export const KEY_OFFSETS = new Map<string, number>([...LOWER, ...UPPER].map(([code, off]) => [code, off]));

/** Span of notes the layout reaches: base .. base + 31. */
export const KEY_SPAN = 31;

/** Label to print on the on-screen key `midi` when Z plays `base`. */
export function keyLabel(midi: number, base: number): string | null {
  const off = midi - base;
  const upper = UPPER.find(([, o]) => o === off);
  if (upper) return upper[2];
  const lower = LOWER.find(([, o]) => o === off);
  return lower ? lower[2] : null;
}

/** Picks the octave for Z that covers the most of a piece's range. */
export function fitBase(lo: number, hi: number): number {
  let best = 48;
  let bestCover = -1;
  for (const base of [24, 36, 48, 60, 72]) {
    const cover = Math.max(0, Math.min(hi, base + KEY_SPAN) - Math.max(lo, base) + 1);
    const better = cover > bestCover || (cover === bestCover && Math.abs(base - 48) < Math.abs(best - 48));
    if (better) {
      best = base;
      bestCover = cover;
    }
  }
  return best;
}

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

class ComputerKeyboard {
  private value = 48;
  private listeners = new Set<() => void>();
  private down = new Map<string, number>();
  private started = false;

  /** The note that Z plays. */
  get base(): number {
    return this.value;
  }
  set base(b: number) {
    if (b === this.value) return;
    this.value = b;
    this.listeners.forEach((fn) => fn());
  }

  /** Moves the layout up or down, keeping Z between C1 and C6. */
  shift(semitones: number) {
    this.base = Math.max(24, Math.min(84, this.value + semitones));
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  start() {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const off = KEY_OFFSETS.get(e.code);
      if (off === undefined) return;
      e.preventDefault();
      if (e.repeat || this.down.has(e.code)) return;
      const midi = this.base + off;
      if (midi < 21 || midi > 108) return;
      this.down.set(e.code, midi);
      input.noteOn(midi, 0.75, 'keys', performance.now());
    });
    window.addEventListener('keyup', (e) => {
      const midi = this.down.get(e.code);
      if (midi === undefined) return;
      this.down.delete(e.code);
      input.noteOff(midi, 'keys', performance.now());
    });
    window.addEventListener('blur', () => {
      this.down.clear();
      input.releaseAll('keys');
    });
  }
}

export const computerKeys = new ComputerKeyboard();
