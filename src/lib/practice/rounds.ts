// The rounds of a piece a teacher sets, one of each a day, as they are played at the lesson:
// the notes read aloud, played with their names said, played while counting, then both hands.
// At the lesson there is one go at each, so each day's first go is what counts here.
import type { Hand, Score, SongDef } from '../music/score';
import type { Stage } from './coach';

/** What the player does in a round: read the notes without playing, say their names or count over their playing, or just play. */
export type How = 'read' | 'say' | 'count' | 'play';

export interface Round {
  how: How;
  hands: Hand | 'both';
  title: string;
  /** What to do in it. */
  task: string;
}

/** The share of a piece's tempo its rounds are played at: slow enough to think ahead. */
export const CALM = 0.6;

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six'];
const LENGTHS: Record<number, string> = { 1: 'quarter note', 2: 'half note', 3: 'dotted half note', 4: 'whole note' };

/** How to count while playing one hand: each note's own beats where all of them last whole ones, else the beats of the bar. */
export function countTip(score: Score, hand: Hand): string {
  const lengths = [...new Set(score.notes.filter((n) => n.hand === hand).map((n) => n.dur))].sort((a, b) => a - b);
  if (score.time[1] === 4 && lengths.length && lengths.every((d) => LENGTHS[d])) {
    const each = lengths.map((d) => `${NUMBERS.slice(0, d).join(' ')} for a ${LENGTHS[d]}`);
    return `Count each note aloud as you play it: ${each.length > 1 ? `${each.slice(0, -1).join(', ')} and ${each[each.length - 1]}` : each[0]}.`;
  }
  return `Count the beats of each bar aloud as you play: ${NUMBERS.slice(0, score.time[1] === 8 ? score.time[0] / 3 : score.time[0]).join(' ')}.`;
}

/** The rounds of a piece: for one hand, all but the last. */
export function roundsOf(score: Score): Round[] {
  const two = score.hands.length > 1;
  const hand: Hand = score.hands.includes('R') || !score.hands.length ? 'R' : 'L';
  const name = two ? 'Right hand' : 'Play it';
  return [
    { how: 'read', hands: hand, title: 'Read the notes aloud', task: `Don’t play yet. Say the name of each ${two ? 'right-hand ' : ''}note as the line reaches it. Its name shows just after.` },
    { how: 'say', hands: hand, title: `${name}, saying the notes`, task: 'Say each note’s name aloud as you play it.' },
    { how: 'count', hands: hand, title: `${name}, counting`, task: countTip(score, hand) },
    ...(two ? [{ how: 'play', hands: 'both', title: 'Both hands together', task: 'Play both hands together.' } as const] : []),
  ];
}

/** What is played in a round: its hand alone, or both, at the calm tempo. */
export function roundDef(piece: SongDef, { hands }: Round): SongDef {
  return { ...piece, bpm: Math.round(CALM * piece.bpm), ...(hands === 'R' ? { lh: undefined } : hands === 'L' ? { rh: undefined } : {}) };
}

/** The coach's steps (coach.ts) that lead up to each round, until it has been right once. */
const HELP: Record<How, string[]> = { read: ['say'], say: ['say-R', 'say-both'], count: ['count-R', 'count-both'], play: ['wait-both', 'slow'] };
export const helpFor = ({ how }: Round, stages: Stage[]): Stage[] => stages.filter((s) => HELP[how].includes(s.id));
/** The first of the coach's steps after those: from there on the piece comes up to its own tempo. */
export const stageAfter = (stages: Stage[]): number => stages.findIndex((s) => !Object.values(HELP).flat().includes(s.id));

/** How a round went on a day: right at the first go, right after more practice of it, or played and not right yet. */
export type Mark = 'first' | 'later' | 'tried';
/** How a piece's rounds went, by date (YYYY-MM-DD): a mark for each, or null where it wasn't played. */
export type RoundLog = Record<string, (Mark | null)[]>;

/** The log with a go at round `i` of `of`. It is a first go if nothing of the round was practised before it that day. */
export function withGo(log: RoundLog, on: string, i: number, of: number, { good, cold }: { good: boolean; cold: boolean }): RoundLog {
  const marks = log[on]?.length === of ? [...log[on]] : Array<Mark | null>(of).fill(null);
  if (good) marks[i] = marks[i] === 'first' || (cold && marks[i] === null) ? 'first' : 'later';
  else marks[i] ??= 'tried';
  return { ...log, [on]: marks };
}

const right = (m: Mark | null | undefined) => m === 'first' || m === 'later';

/** The rounds left for a day, by number: those not played yet, or else those not right yet. */
export function roundsLeft(log: RoundLog | undefined, on: string, of: number): number[] {
  const marks = log?.[on] ?? [];
  const all = Array.from({ length: of }, (_, i) => i);
  const unplayed = all.filter((i) => !marks[i]);
  return unplayed.length ? unplayed : all.filter((i) => !right(marks[i]));
}

/** Whether round `i` has been right on any day. */
export const everRight = (log: RoundLog | undefined, i: number): boolean => Object.values(log ?? {}).some((marks) => right(marks[i]));

/** Whether every round was right that day. */
export const allRight = (log: RoundLog | undefined, on: string): boolean => !!log?.[on]?.every(right);

/** The last day any round of it was played. */
export const lastPlayed = (log: RoundLog | undefined): string | undefined => Object.keys(log ?? {}).sort().at(-1);

/** That day, if every round was right at its first go: ready to be played for the teacher. */
export function readyOn(log: RoundLog | undefined): string | null {
  const last = lastPlayed(log);
  return last && log![last].every((m) => m === 'first') ? last : null;
}

const plus = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The seven days to show: those up to the next lesson where it is within a week, else from the first day played, or the last seven. */
export function weekOf(log: RoundLog | undefined, today: string, lesson = ''): string[] {
  const span = 6;
  const first = Object.keys(log ?? {}).filter((d) => d >= plus(today, -span)).sort()[0] ?? today;
  const from = lesson >= today && lesson <= plus(today, span) ? plus(lesson, -span) : first;
  return Array.from({ length: span + 1 }, (_, i) => plus(from, i));
}
