import { describe, expect, it } from 'vitest';
import { readPiece, setOwn } from '../content/own';
import type { Mark } from './practice/rounds';
import { EMPTY_PROGRESS, type Progress } from './store';
import { shortDate, sinceLastLesson, summaryText } from './teacher';

const NOW = new Date('2026-12-21T18:00:00');

function progress(patch: Partial<Progress>): Progress {
  return { ...EMPTY_PROGRESS, ...patch, teacher: { ...EMPTY_PROGRESS.teacher, ...patch.teacher } };
}

describe('since the last lesson', () => {
  it('runs from the last lesson to today', () => {
    const p = progress({
      days: { '2026-12-13': 900, '2026-12-14': 300, '2026-12-15': 30, '2026-12-20': 1200 },
      teacher: { ...EMPTY_PROGRESS.teacher, lessons: [{ on: '2026-12-14', notes: '', tasks: [] }] },
    });
    const s = sinceLastLesson(p, NOW);
    expect(s.from).toBe('2026-12-14');
    expect(s.days.length).toBe(8);
    expect(s.practised).toBe(2);
    expect(s.minutes).toBe(26);
  });

  it('covers the last seven days before the first lesson', () => {
    const s = sinceLastLesson(progress({}), NOW);
    expect(s.from).toBe('2026-12-15');
    expect(s.days.length).toBe(7);
  });

  it('lists what was finished, played, proven and tested since', () => {
    const run = (good: string[], on: string) => ({ good, last: { on, score: 0.9, good: true }, tries: 4 });
    const p = progress({
      lessons: { beat: { stars: 2, at: '2026-12-16T10:00:00' }, 'find-c': { stars: 3, at: '2026-12-01T10:00:00' }, eighths: { stars: 0, at: '2026-12-17T10:00:00' } },
      runs: {
        'mary-had-a-little-lamb': run(['2026-12-15', '2026-12-17', '2026-12-19'], '2026-12-19'),
        'lightly-row': run(['2026-12-20'], '2026-12-20'),
        'keys-white': run([], '2026-12-18'),
        'hot-cross-buns': run(['2026-12-02'], '2026-12-02'),
      },
      checks: { keyboard: { on: '2026-12-18', marks: 121, best: 121, passed: '2026-12-18' }, rhythm: { on: '2026-12-02', marks: 90, best: 90 } },
    });
    const s = sinceLastLesson(p, NOW);
    expect(s.lessons.map((l) => l.id)).toEqual(['beat']);
    expect(s.played.map((x) => [x.id, x.times, x.days])).toEqual([
      ['lightly-row', 1, 1],
      ['mary-had-a-little-lamb', 3, 3],
    ]);
    expect(s.drills.map((x) => x.id)).toEqual(['keys-white']);
    expect(s.proven.map((x) => x.id)).toContain('mary-had-a-little-lamb');
    expect(s.proven.map((x) => x.id)).not.toContain('lightly-row');
    expect(s.tests).toEqual([{ unit: 'keyboard', title: 'The keyboard and the beat', marks: 121, passed: true }]);
    const text = summaryText(p, NOW);
    expect(text).toContain('Lightly Row (right once)');
    expect(text).toContain('Mary Had a Little Lamb (right 3 times, on 3 days)');
    expect(text).toContain('Test on The keyboard and the beat: 121 of 150, passed.');
  });

  it('counts the pieces the teacher set among them', () => {
    const r = readPiece('Three notes\nR: C4q D4 E4h');
    if (!('piece' in r)) throw new Error(r.problem);
    const { piece } = r;
    setOwn([piece]);
    const p = progress({
      runs: { [piece.id]: { good: ['2026-12-19', '2026-12-20'], times: 3, last: { on: '2026-12-20', score: 0.9, good: true }, tries: 3 } },
      learned: { [piece.id]: '2026-12-20' },
      teacher: { ...EMPTY_PROGRESS.teacher, pieces: [piece] },
    });
    expect(sinceLastLesson(p, NOW).learned.map((x) => x.id)).toEqual([piece.id]);
    expect(summaryText(p, NOW)).toContain('Learned: Three notes');
    const rounds = { [piece.id]: { '2026-12-19': ['first', 'first', 'first'] as Mark[], '2026-12-20': ['first', 'later', 'first'] as Mark[] } };
    expect(summaryText({ ...p, rounds }, NOW)).toContain(`Three notes, on ${shortDate('2026-12-20')}: 2 of 3 rounds right on the first go.`);
    setOwn([]);
  });
});

describe('summary text', () => {
  it('says what the latest film of each view showed', () => {
    const text = summaryText(
      progress({
        looks: [
          { on: '2026-12-01', view: 'body', good: [], fix: ['seat-high'] },
          { on: '2026-12-16', view: 'right', good: ['wrist'], fix: ['fingers-low'] },
          { on: '2026-12-19', view: 'right', good: ['wrist', 'knuckles'], fix: ['fingers-low'] },
          { on: '2026-12-20', view: 'left', good: [], fix: [], skipped: true },
        ],
      }),
      NOW,
    );
    expect(text.split('\n').filter((l) => l.startsWith('On video'))).toEqual(['On video, right hand: wrist level, knuckles up; to work on: fingers curved.']);
  });

  it('lists practice, tasks and marks', () => {
    const p = progress({
      days: { '2026-12-20': 600 },
      teacher: {
        ...EMPTY_PROGRESS.teacher,
        tasks: [
          { id: 'a', text: 'C major scale, right hand', done: true },
          { id: 'b', text: 'Count aloud', done: false },
        ],
        marks: { 'tech.posture': { level: 'secure', on: '2026-12-14' } },
      },
    });
    const text = summaryText(p, NOW);
    expect(text).toContain('Practised on 1 of 7 days, 10 minutes in all.');
    expect(text).toContain('[x] C major scale, right hand');
    expect(text).toContain('[ ] Count aloud');
    expect(text).toContain('Sitting at the piano (secure)');
  });
});
