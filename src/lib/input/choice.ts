// Choosing between answers with the piano, so that nobody has to reach for the screen: an
// answer that names a key is given by that key, and any others by C, D, E and F in turn.
import { MOMENT_MS } from './answer';
import { input } from './hub';

const KEY: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, Do: 0, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };
const IN_TURN = ['C', 'D', 'E', 'F'];

export interface AnswerKeys {
  /** The key of each answer, from 0 for C to 11 for B; null where it has none. */
  keys: (number | null)[];
  /** What the keys are called beside the answers; none where the answers name them. */
  names: string[] | null;
}

/** The key that gives each answer, in any octave. */
export function keysFor(options: string[]): AnswerKeys {
  const own = options.map((o) => {
    const [, name, sign] = o.match(/^([A-G]|Do|Re|Mi|Fa|Sol|La|Si)([♯♭]?)(?: (?:major|minor))?$/) ?? [];
    return name ? (KEY[name] + (sign === '♯' ? 1 : sign === '♭' ? 11 : 0)) % 12 : null;
  });
  const named = own.filter((k) => k !== null);
  if (named.length && new Set(named).size === named.length) return { keys: own, names: null };
  const names = options.map((_, i) => IN_TURN[i] ?? '');
  return { keys: names.map((n) => KEY[n] ?? null), names };
}

/** Clear keys are kept this long, until those struck with them are known to be the piano's. */
const KEPT_MS = 1000;

/**
 * Calls `chosen` with the answer each press gives. Through the microphone that is a key known to
 * be the piano's, and the lowest clear one of its moment, as a key's partials lie above it. Keys
 * from before `since`, on the clock events use, don't count: the question may still be sounding.
 */
export function onChoice(keys: (number | null)[], chosen: (answer: number) => void, since: () => number): () => void {
  let heard: { midi: number; time: number }[] = [];
  const offKeys = input.subscribe((e) => {
    if (e.on && e.source === 'mic' && e.clear) heard = [...heard.filter((k) => e.time - k.time < KEPT_MS), e];
  });
  const offPresses = input.onPress(({ midi, source, time }) => {
    if (time < since()) return;
    if (source === 'mic' && heard.some((k) => k.midi < midi && Math.abs(k.time - time) < MOMENT_MS)) return;
    const k = keys.indexOf(midi % 12);
    if (k >= 0) chosen(k);
  });
  return () => {
    offKeys();
    offPresses();
  };
}
