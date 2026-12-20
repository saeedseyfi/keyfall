import { describe, expect, it } from 'vitest';
import { FREEZES, dayKey, lessonsDone, streakOf, type Progress } from './store';

const NOW = new Date('2026-12-20T15:00:00');

function dateBefore(days: number): string {
  const d = new Date(NOW);
  d.setDate(d.getDate() - days);
  return dayKey(d);
}

/** Progress with `seconds` of practice on each of the days that many days before NOW. */
function practised(daysAgo: number[], seconds = 300): Progress {
  const days: Record<string, number> = {};
  for (const n of daysAgo) days[dateBefore(n)] = seconds;
  return { songs: {}, lessons: {}, days, trainer: { best: 0, answered: 0, correct: 0 }, setups: {} };
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('streak', () => {
  it('counts days in a row, with today once it is practised', () => {
    expect(streakOf(practised([]), NOW)).toEqual({ days: 0, freezes: FREEZES.start, frozen: [] });
    expect(streakOf(practised([1, 2, 3]), NOW).days).toBe(3);
    expect(streakOf(practised([0, 1, 2, 3]), NOW).days).toBe(4);
  });

  it('needs a minute of practice for a day to count', () => {
    expect(streakOf(practised([0], 59), NOW).days).toBe(0);
    expect(streakOf(practised([0], 60), NOW).days).toBe(1);
  });

  it('spends a freeze on each missed day', () => {
    expect(streakOf(practised([0, 1, 3]), NOW)).toEqual({ days: 3, freezes: FREEZES.start - 1, frozen: [dateBefore(2)] });
    // Yesterday is over, so it spends a freeze before today is practised.
    expect(streakOf(practised([2, 3]), NOW)).toEqual({ days: 2, freezes: FREEZES.start - 1, frozen: [dateBefore(1)] });
  });

  it('ends when a missed day finds no freeze left', () => {
    expect(streakOf(practised([0, 4]), NOW)).toEqual({ days: 1, freezes: 0, frozen: [] });
  });

  it('earns a freeze every seven days, up to the most a player can hold', () => {
    expect(streakOf(practised(range(7)), NOW).freezes).toBe(FREEZES.start + 1);
    expect(streakOf(practised(range(30)), NOW).freezes).toBe(FREEZES.max);
  });
});

describe('lessons', () => {
  it('counts a lesson as done only with a star', () => {
    const p = practised([]);
    p.lessons = { a: { stars: 0, at: '' }, b: { stars: 2, at: '' } };
    expect(Object.keys(lessonsDone(p))).toEqual(['b']);
  });
});
