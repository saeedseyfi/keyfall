// How to learn a piece: listen, one hand at a time while the music waits, both together, then
// in time and up to tempo. After each run it says what comes next. A spot that keeps going
// wrong is taken out, slowed down and repeated until it is right three times running, as good
// pianists practise (Duke, Simmons & Cash 2009).
import { measureAt } from '../music/parse';
import { clickUnit, type Hand, type Score } from '../music/score';
import type { Guide, Loop, RunResult, SessionConfig } from './session';

export interface Stage {
  id: string;
  title: string;
  tip: string;
  config: Pick<SessionConfig, 'mode' | 'hands' | 'tempo' | 'accompany'>;
  guide: Guide;
  /** The player says the names or counts over their playing. */
  aloud?: boolean;
}

const HAND = { R: 'Right hand', L: 'Left hand' } as const;

/**
 * `reads` is whether the player can read the staff yet; until then the falling notes help. With
 * `aloud`, for the pieces a teacher sets, the first steps are said aloud, as in lessons: the
 * names of the notes, then the beats.
 */
export function stagesFor(score: Score, reads: boolean, aloud = false): Stage[] {
  const first: Guide = reads ? 'lights' : 'notes';
  const then: Guide = reads ? 'sheet' : 'lights';
  const stage = (id: string, title: string, tip: string, config: Partial<Stage['config']>, guide: Guide): Stage => ({
    id,
    title,
    tip,
    config: { mode: 'play', hands: 'both', tempo: 1, accompany: false, ...config },
    guide,
  });
  const two = score.hands.length > 1;
  const wait = (hands: 'both' | Hand, title: string) => stage(`wait-${hands}`, title, 'The music waits for each note. Take your time and use the fingers shown.', { mode: 'wait', hands }, first);
  const slow = stage('slow', 'In time, slowly', 'After a bar of clicks the music keeps going. Keep up with it, even past a wrong note.', { tempo: 0.6 }, first);
  const up = [
    ...(two ? [stage('nearly', 'A little faster', 'From the sheet now. Look ahead to the next bar.', { tempo: 0.8 }, then)] : []),
    stage('whole', 'At its own tempo', 'From the sheet, as you will play it for real.', {}, then),
  ];
  if (aloud) {
    const hands = two ? 'R' : 'both';
    const play = two ? HAND.R : 'Play it';
    const beats = Array.from({ length: Math.round(score.measureBeats / clickUnit(score.time)) }, (_, i) => i + 1).join(' ');
    return [
      stage('say', 'Say the notes', `Listen, and say the name of each ${two ? 'right-hand ' : ''}note aloud as it comes.`, { mode: 'listen', tempo: 0.6 }, first),
      { ...stage(`say-${hands}`, `${play}, saying the notes`, 'Say each name aloud as you play it. The music waits for you.', { mode: 'wait', hands }, first), aloud: true },
      { ...stage(`count-${hands}`, `${play}, counting`, `Count ${beats} aloud with the clicks, and play along.`, { hands, tempo: 0.6 }, first), aloud: true },
      ...(two ? [wait('both', 'Hands together, note by note'), slow] : []),
      ...up,
    ];
  }
  return [
    stage('listen', 'Listen', 'Hear how it goes, and follow the notes with your eyes.', { mode: 'listen' }, first),
    ...(two ? [wait('R', `${HAND.R} alone`), wait('L', `${HAND.L} alone`), wait('both', 'Hands together, note by note')] : [wait('both', 'Note by note')]),
    slow,
    ...up,
  ];
}

/** Bars by number, as in "bars 3 to 4". */
export const barsText = ([a, b]: [number, number]) => (a === b ? `bar ${a}` : `bars ${a} to ${b}`);

/** Bars of a run with slips in them: [bar number, slips]. */
export type Slips = [number, number][];

/** The bars that hold most of the slips, if they lie close together: up to three. */
export function weakSpot(slips: Slips): [number, number] | null {
  const total = slips.reduce((sum, [, n]) => sum + n, 0);
  if (total < 2) return null;
  let best: { from: number; to: number; n: number } | null = null;
  for (const [from] of slips) {
    for (let to = from; to <= from + 2; to++) {
      const n = slips.reduce((sum, [bar, k]) => sum + (bar >= from && bar <= to ? k : 0), 0);
      // The fewest bars that hold the slips.
      if (!best || n > best.n || (n === best.n && to - from < best.to - best.from)) best = { from, to, n };
    }
  }
  return best && best.n >= 0.5 * total ? [best.from, best.to] : null;
}

export type Next = { kind: 'on' } | { kind: 'loop'; bars: [number, number] } | { kind: 'again' };

/** Least accuracy to go on from a stage. */
export const PASS = { wait: 0.9, play: 0.85, listen: 0 };

export function nextFor(r: Pick<RunResult, 'mode' | 'accuracy' | 'slips'>): Next {
  if (r.accuracy >= PASS[r.mode]) return { kind: 'on' };
  const bars = weakSpot(r.slips);
  return bars ? { kind: 'loop', bars } : { kind: 'again' };
}

/** The tempo to try again at when slips are spread all over a run. */
export const slowerThan = (tempo: number) => Math.min(tempo, Math.max(0.4, Math.round((tempo - 0.15) * 20) / 20));

/** After this many tries that went wrong something else comes first, and this one comes back later. */
export const MOST_TRIES = 3;

/** After this many passes at a spot without getting it right three times running, it is left for later. */
export const MOST_PASSES = 12;

/** What follows something played for real or a set of questions: what comes next, the bars that went wrong, or the whole once more. */
export type Way = 'next' | 'practise' | 'again';

/** `failed` counts the tries that weren't good, the last one included; `spot` is whether there are bars to mend first. */
export function wayOn({ good, failed, spot = false, once = false }: { good: boolean; failed: number; spot?: boolean; /** A test: one try only. */ once?: boolean }): Way {
  if (once || (!good && failed >= MOST_TRIES)) return 'next';
  return spot ? 'practise' : good ? 'next' : 'again';
}

/** Repeating a spot: how many times running it was right, and the tempo it has come down to. */
export interface Drill {
  bars: [number, number];
  right: number;
  wrong: number;
  tempo: number;
}

export const RIGHT_RUNNING = 3;
/** Each pass must be nearly faultless to count. */
const RIGHT = 0.94;

export const startDrill = (bars: [number, number], tempo: number): Drill => ({ bars, right: 0, wrong: 0, tempo: Math.min(tempo, 0.7) });

/** After a pass: one more right, or back to none, and slower after two wrong running. */
export function afterPass(d: Drill, accuracy: number): Drill {
  if (accuracy >= RIGHT) return { ...d, right: d.right + 1, wrong: 0 };
  const wrong = d.wrong + 1;
  return wrong >= 2 && d.tempo > 0.45 ? { ...d, right: 0, wrong: 0, tempo: Math.round((d.tempo - 0.1) * 100) / 100 } : { ...d, right: 0, wrong };
}

/** The beats of bars by number, an upbeat before the first of them included. */
export function loopOf(score: Score, [from, to]: [number, number]): Loop | null {
  const a = score.measures.find((m) => m.number === from);
  const b = score.measures.find((m) => m.number === to);
  return a && b ? { start: a.start, end: b.start + b.length } : null;
}

/** Counts slips by bar number. */
export function slipsByBar(score: Score, beats: readonly number[]): Slips {
  const n = new Map<number, number>();
  for (const b of beats) {
    const bar = score.measures[measureAt(score, b + 1e-6)]?.number ?? 1;
    n.set(bar, (n.get(bar) ?? 0) + 1);
  }
  return [...n].sort((a, b) => a[0] - b[0]);
}
