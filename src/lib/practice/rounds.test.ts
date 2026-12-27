import { describe, expect, it } from 'vitest';
import { buildScore, scoreOf } from '../music/parse';
import type { SongDef } from '../music/score';
import { stagesFor } from './coach';
import { allRight, countTip, everRight, helpFor, readyOn, roundDef, roundsLeft, roundsOf, stageAfter, weekOf, withGo, type RoundLog } from './rounds';

const piece: SongDef = { id: 'rounds-two', title: 'T', composer: '', level: 1, bpm: 90, time: [4, 4], rh: 'C4q C4 C4 D4 | E4h D4', lh: 'C3+E3+G3w | B2+D3+G3w' };
const score = scoreOf(piece);
const alone = scoreOf({ ...piece, id: 'rounds-one', lh: undefined });
const of = 4;

describe('the rounds of a piece', () => {
  it('are read, said, counted and played, as at the lesson', () => {
    expect(roundsOf(score).map((r) => `${r.how} ${r.hands}`)).toEqual(['read R', 'say R', 'count R', 'play both']);
    expect(roundsOf(alone).map((r) => `${r.how} ${r.hands}`)).toEqual(['read R', 'say R', 'count R']);
  });

  it('are played calmly, with the hand they are for', () => {
    const [, say, , both] = roundsOf(score);
    const right = roundDef(piece, say);
    expect(right).toMatchObject({ bpm: 54, rh: piece.rh });
    expect(buildScore(right).score.hands).toEqual(['R']);
    expect(roundDef(piece, both)).toEqual({ ...piece, bpm: 54 });
  });

  it('have the coach’s steps that lead up to them', () => {
    const steps = (s: typeof score) => roundsOf(s).map((r) => helpFor(r, stagesFor(s, false, true)).map((x) => x.id));
    expect(steps(score)).toEqual([['say'], ['say-R'], ['count-R'], ['wait-both', 'slow']]);
    expect(steps(alone)).toEqual([['say'], ['say-both'], ['count-both']]);
    const after = (s: typeof score) => stagesFor(s, false, true).map((x) => x.id).slice(stageAfter(stagesFor(s, false, true)));
    expect(after(score)).toEqual(['nearly', 'whole']);
    expect(after(alone)).toEqual(['whole']);
    // What is said over the playing isn't judged.
    expect(stagesFor(score, false, true).filter((s) => s.aloud).map((s) => s.id)).toEqual(['say-R', 'count-R']);
  });

  it('say how to count: each note where all last whole beats, else the beats of the bar', () => {
    const tip = (time: [number, number], rh: string) => countTip(buildScore({ ...piece, id: `tip-${rh}`, time, rh, lh: undefined }).score, 'R');
    expect(tip([4, 4], 'C4q D4 E4h')).toBe('Count each note aloud as you play it: one for a quarter note and one two for a half note.');
    expect(tip([3, 4], 'C4h.')).toBe('Count each note aloud as you play it: one two three for a dotted half note.');
    expect(tip([4, 4], 'C4e D4 E4q F4h')).toContain('one two three four');
    expect(tip([4, 4], 'C4e D4 E4q F4h')).not.toContain('quarter');
    expect(tip([6, 8], 'C4q. D4q.')).toContain('as you play: one two.');
  });
});

describe('how the rounds went', () => {
  const go = (log: RoundLog, on: string, i: number, good: boolean, cold = true) => withGo(log, on, i, of, { good, cold });
  const day = (n: number) => `2026-03-0${n}`;

  it('tells a right first go from one after practice, and keeps the best of the day', () => {
    let log = go({}, day(1), 0, true);
    log = go(log, day(1), 1, false);
    expect(log[day(1)]).toEqual(['first', 'tried', null, null]);
    log = go(log, day(1), 1, true, false);
    // Shown how it goes before its first go.
    log = go(log, day(1), 2, true, false);
    log = go(log, day(1), 0, false, false);
    expect(log[day(1)]).toEqual(['first', 'later', 'later', null]);
    // The next day starts afresh.
    expect(go(log, day(2), 1, true)[day(2)]).toEqual([null, 'first', null, null]);
    expect(everRight(log, 1)).toBe(true);
    expect(everRight(log, 3)).toBe(false);
  });

  it('leaves the rounds not played yet, then those not right yet', () => {
    expect(roundsLeft(undefined, day(1), of)).toEqual([0, 1, 2, 3]);
    let log = go(go({}, day(1), 0, true), day(1), 1, false);
    expect(roundsLeft(log, day(1), of)).toEqual([2, 3]);
    log = go(go(log, day(1), 2, true), day(1), 3, false);
    expect(roundsLeft(log, day(1), of)).toEqual([1, 3]);
    expect(allRight(log, day(1))).toBe(false);
    log = go(go(log, day(1), 1, true, false), day(1), 3, true, false);
    expect(roundsLeft(log, day(1), of)).toEqual([]);
    expect(allRight(log, day(1))).toBe(true);
    expect(roundsLeft(log, day(2), of)).toEqual([0, 1, 2, 3]);
  });

  it('is ready for the teacher once all came right at the first go the last day it was played', () => {
    const all = (log: RoundLog, on: string, good: boolean) => [0, 1, 2, 3].reduce((l, i) => go(l, on, i, i > 0 || good), log);
    expect(readyOn(undefined)).toBeNull();
    expect(readyOn(go({}, day(1), 0, true))).toBeNull();
    expect(readyOn(all({}, day(1), true))).toBe(day(1));
    expect(readyOn(all(all({}, day(1), true), day(2), false))).toBeNull();
    expect(readyOn(all(all({}, day(1), false), day(2), true))).toBe(day(2));
  });

  it('shows the seven days up to the lesson, or from the first one played', () => {
    const week = (log: RoundLog | undefined, today: string, lesson?: string) => {
      const days = weekOf(log, today, lesson);
      expect(days).toHaveLength(7);
      expect(days).toContain(today);
      return [days[0], days[6]];
    };
    expect(week(undefined, '2026-12-27')).toEqual(['2026-12-27', '2027-01-02']);
    expect(week(undefined, '2026-12-27', '2027-01-02')).toEqual(['2026-12-27', '2027-01-02']);
    expect(week(undefined, '2026-12-27', '2026-12-29')).toEqual(['2026-12-23', '2026-12-29']);
    // Too far off, or past.
    expect(week({ '2026-12-26': [] }, '2026-12-27', '2027-01-09')).toEqual(['2026-12-26', '2027-01-01']);
    expect(week({ '2026-12-01': [], '2026-12-22': [] }, '2026-12-27', '2026-12-26')).toEqual(['2026-12-22', '2026-12-28']);
  });
});
