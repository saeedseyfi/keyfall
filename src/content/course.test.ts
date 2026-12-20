import { describe, expect, it } from 'vitest';
import { buildScore } from '../lib/music/parse';
import { LESSONS, UNITS } from './course';

describe('course', () => {
  it('has unique lesson ids', () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has eight units of three lessons', () => {
    expect(UNITS.length).toBe(8);
    for (const u of UNITS) expect(u.lessons.length).toBe(3);
  });

  for (const lesson of LESSONS) {
    it(`${lesson.title} has valid steps`, () => {
      for (const step of lesson.steps) {
        if (step.kind === 'play') {
          const { errors, warnings } = buildScore(step.song);
          expect(errors).toEqual([]);
          expect(warnings).toEqual([]);
        }
        if (step.kind === 'quiz') expect(step.options[step.answer]).toBeDefined();
        if (step.kind === 'find') expect(step.targets.length).toBeGreaterThan(0);
      }
    });
  }
});
