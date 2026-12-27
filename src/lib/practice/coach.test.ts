import { describe, expect, it } from 'vitest';
import { buildScore, scoreOf } from '../music/parse';
import { PATH } from '../../content/path';
import { songById } from '../../content/songs';
import { MOST_TRIES, RIGHT_RUNNING, afterPass, loopOf, nextFor, slipsByBar, slowerThan, stagesFor, startDrill, wayOn, weakSpot, type Drill } from './coach';
import { PracticeSession } from './session';

const two = buildScore({ id: 'coach-two', title: 't', composer: 't', level: 1, bpm: 60, time: [4, 4], pickup: 1, rh: 'G4q | C4q D4 E4 F4 | G4w | C4h.', lh: 'rq | C3w | G2w | C3h.' }).score;
const one = buildScore({ id: 'coach-one', title: 't', composer: 't', level: 1, bpm: 60, time: [4, 4], rh: 'C4q D4 E4 F4 | G4w' }).score;

describe('stages', () => {
  it('start by listening and end at full tempo with everything', () => {
    for (const score of [one, two]) {
      for (const reads of [false, true]) {
        for (const aloud of [false, true]) {
          const s = stagesFor(score, reads, aloud);
          expect(s[0].config.mode).toBe('listen');
          expect(s.at(-1)!.config).toEqual({ mode: 'play', hands: 'both', tempo: 1, accompany: false });
          expect(new Set(s.map((x) => x.id)).size).toBe(s.length);
        }
      }
    }
  });

  it('take a piece for two hands one hand at a time first', () => {
    expect(stagesFor(two, true).map((s) => s.config.hands).slice(1, 4)).toEqual(['R', 'L', 'both']);
    expect(stagesFor(one, true).some((s) => s.config.hands !== 'both')).toBe(false);
  });

  it('take a teacher’s piece as teachers do: say the notes, say and play, count and play, then both hands', () => {
    const steps = (score: typeof two) => stagesFor(score, true, true).map((s) => `${s.config.mode} ${s.config.hands} ${s.config.tempo}`);
    expect(steps(two)).toEqual(['listen both 0.6', 'wait R 1', 'play R 0.6', 'wait both 1', 'play both 0.6', 'play both 0.8', 'play both 1']);
    expect(steps(one)).toEqual(['listen both 0.6', 'wait both 1', 'play both 0.6', 'play both 1']);
    const count = (time: [number, number], rh: string) => stagesFor(buildScore({ id: `count-${time}`, title: 't', composer: 't', level: 1, bpm: 60, time, rh }).score, true, true)[2].tip;
    expect(count([4, 4], 'C4w')).toContain('Count 1 2 3 4 aloud');
    expect(count([3, 4], 'C4h.')).toContain('Count 1 2 3 aloud');
    expect(count([6, 8], 'C4h.')).toContain('Count 1 2 aloud');
  });

  it('give less help and more speed as they go', () => {
    const help = { notes: 2, lights: 1, sheet: 0 };
    for (const [reads, aloud] of [[false, false], [true, false], [false, true], [true, true]]) {
      const s = stagesFor(two, reads, aloud);
      for (let i = 1; i < s.length; i++) expect(help[s[i].guide]).toBeLessThanOrEqual(help[s[i - 1].guide]);
      const tempi = s.filter((x) => x.config.mode === 'play').map((x) => x.config.tempo);
      expect(tempi).toEqual([...tempi].sort((a, b) => a - b));
    }
    expect(stagesFor(two, true).at(-1)!.guide).toBe('sheet');
    // Falling notes only until the player can read.
    expect(stagesFor(two, true).some((x) => x.guide === 'notes')).toBe(false);
  });
});

describe('weak spots', () => {
  it('are the few bars that hold most of the slips', () => {
    expect(weakSpot([[3, 4]])).toEqual([3, 3]);
    expect(weakSpot([[2, 1], [5, 2], [6, 3], [9, 1]])).toEqual([5, 6]);
    expect(weakSpot([[1, 1], [2, 1], [3, 1], [4, 1]])).toEqual([1, 3]);
  });

  it('are nowhere when the slips are spread out, or next to none', () => {
    expect(weakSpot([[1, 1], [5, 1], [9, 1], [13, 1]])).toBeNull();
    expect(weakSpot([[4, 1]])).toBeNull();
    expect(weakSpot([])).toBeNull();
  });

  it('decide what comes after a run', () => {
    expect(nextFor({ mode: 'play', accuracy: 0.9, slips: [[3, 2]] })).toEqual({ kind: 'on' });
    expect(nextFor({ mode: 'wait', accuracy: 0.85, slips: [[3, 2], [4, 1]] })).toEqual({ kind: 'loop', bars: [3, 4] });
    expect(nextFor({ mode: 'play', accuracy: 0.5, slips: [[1, 1], [5, 1], [9, 1], [13, 1]] })).toEqual({ kind: 'again' });
  });
});

describe('repeating a spot', () => {
  const passes = (list: number[], from: Drill = startDrill([3, 4], 1)) => list.reduce(afterPass, from);

  it('takes three right passes running', () => {
    expect(passes([1, 1]).right).toBe(2);
    expect(passes([1, 1, 1]).right).toBe(RIGHT_RUNNING);
    expect(passes([1, 1, 0.8, 1]).right).toBe(1);
  });

  it('slows down after two wrong passes running, but not to a crawl', () => {
    expect(startDrill([3, 4], 1).tempo).toBe(0.7);
    expect(startDrill([3, 4], 0.6).tempo).toBe(0.6);
    expect(passes([0.5]).tempo).toBe(0.7);
    expect(passes([0.5, 0.5]).tempo).toBe(0.6);
    expect(passes([0.5, 1, 0.5]).tempo).toBe(0.7);
    expect(passes(Array(20).fill(0)).tempo).toBeCloseTo(0.4, 5);
  });
});

describe('bars', () => {
  it('are looped and counted by their numbers, past an upbeat', () => {
    expect(loopOf(two, [1, 1])).toEqual({ start: 1, end: 5 });
    expect(loopOf(two, [1, 2])).toEqual({ start: 1, end: 9 });
    expect(loopOf(two, [7, 8])).toBeNull();
    expect(slipsByBar(two, [1, 2, 6, 5])).toEqual([[1, 2], [2, 2]]);
  });

  it('loop in a session set up for every piece of the path', () => {
    for (const id of PATH.flatMap((u) => u.pieces)) {
      const score = scoreOf(songById(id)!);
      const bars = score.measures.filter((m) => m.number > 0);
      const loop = loopOf(score, [bars[0].number, bars[1].number])!;
      const s = new PracticeSession(score, { ...stagesFor(score, true).at(-1)!.config, loop, countIn: false });
      s.restart();
      expect(s.pos, id).toBe(loop.start);
    }
  });
});

describe('what follows a run', () => {
  it('goes on after a good one, once its weak bars are mended', () => {
    expect(wayOn({ good: true, failed: 0 })).toBe('next');
    expect(wayOn({ good: true, failed: MOST_TRIES, spot: true })).toBe('practise');
  });

  it('goes to the bars that went wrong, or tries the whole again', () => {
    expect(wayOn({ good: false, failed: 1, spot: true })).toBe('practise');
    expect(wayOn({ good: false, failed: 1 })).toBe('again');
  });

  it('turns to something else after a few that went wrong, and at once in a test', () => {
    expect(wayOn({ good: false, failed: MOST_TRIES, spot: true })).toBe('next');
    expect(wayOn({ good: false, failed: 1, spot: true, once: true })).toBe('next');
  });

  it('tries again slower, down to a limit', () => {
    expect(slowerThan(1)).toBe(0.85);
    expect(slowerThan(0.6)).toBe(0.45);
    expect(slowerThan(0.45)).toBe(0.4);
    expect(slowerThan(0.35)).toBe(0.35);
  });
});
