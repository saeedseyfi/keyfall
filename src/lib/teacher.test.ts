import { describe, expect, it } from 'vitest';
import { EMPTY_PROGRESS, type Progress } from './store';
import { sinceLastLesson, summaryText } from './teacher';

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

  it('lists the lessons finished and the pieces played since', () => {
    const p = progress({
      lessons: { beat: { stars: 2, at: '2026-12-16T10:00:00' }, 'find-c': { stars: 3, at: '2026-12-01T10:00:00' }, eighths: { stars: 0, at: '2026-12-17T10:00:00' } },
      songs: { twinkle: { stars: 1, best: 0.8, plays: 4, last: '2026-12-19T10:00:00', hands: {} }, 'hot-cross-buns': { stars: 3, best: 1, plays: 2, last: '2026-12-02T10:00:00', hands: {} } },
    });
    const s = sinceLastLesson(p, NOW);
    expect(s.lessons.map((l) => l.id)).toEqual(['beat']);
    expect(s.songs.map((x) => x.id)).toEqual(['twinkle']);
  });
});

describe('summary text', () => {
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
