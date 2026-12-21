import { describe, expect, it } from 'vitest';
import { featuresOf } from '../lib/music/features';
import { buildScore } from '../lib/music/parse';
import { activityById } from './activities';
import { LESSONS, UNITS } from './course';
import { FEATURE_SKILL } from './featureSkills';
import { BEYOND, PATH, PROOFS } from './path';
import { skillById } from './skills';
import { SONGS, songById } from './songs';

/** Skills taught once a lesson is done. */
const taughtBy = (lessonId: string) => new Set(LESSONS.slice(0, LESSONS.findIndex((l) => l.id === lessonId) + 1).flatMap((l) => l.teaches));

/** What a piece asks for that a lesson has not reached yet. */
function untaught(id: string, after: string): string[] {
  const a = activityById(id);
  if (a?.kind !== 'play') return [];
  const taught = taughtBy(after);
  // Technique is played by its pattern, as in the exams, so its ledger lines need no reading.
  if (a.sort === 'technique') taught.add('read.ledger-c').add('read.wide-range');
  return [...featuresOf(a.song, buildScore(a.song).score, ['R', 'L'])].filter((f) => !taught.has(FEATURE_SKILL[f]));
}

describe('path', () => {
  it('has a path for every unit, in order', () => {
    expect(PATH.map((p) => p.unit.id)).toEqual(UNITS.map((u) => u.id));
  });

  it('names activities, lessons and skills that exist', () => {
    expect(new Set(PROOFS.map((p) => p.id)).size).toBe(PROOFS.length);
    for (const u of PATH) {
      const lessons = u.unit.lessons.map((l) => l.id);
      for (const p of u.proofs) {
        expect(lessons, p.id).toContain(p.after);
        expect(p.items.length, p.id).toBeGreaterThan(0);
        for (const id of p.items) expect(activityById(id)?.id, `${p.id}: ${id}`).toBe(id);
        for (const id of p.skills) expect(skillById(id), `${p.id}: ${id}`).toBeDefined();
      }
      expect(lessons).toContain(u.piecesAfter);
      expect(u.learn).toBeLessThanOrEqual(u.pieces.length);
      for (const id of u.pieces) expect(songById(id), id).toBeDefined();
    }
  });

  it('asks only for skills taught by the lesson a proof opens with', () => {
    for (const p of PROOFS) {
      const taught = taughtBy(p.after);
      expect(p.skills.filter((s) => !taught.has(s)), p.id).toEqual([]);
      for (const id of p.items) expect(untaught(id, p.after), `${p.id}: ${id}`).toEqual([]);
    }
  });

  it('opens each piece only once everything in it is taught', () => {
    for (const u of PATH) for (const id of u.pieces) expect(untaught(id, u.piecesAfter), `${u.unit.id}: ${id}`).toEqual([]);
  });

  it('has a place for every library piece', () => {
    const placed = new Set([...PATH.flatMap((u) => u.pieces), ...BEYOND]);
    expect(SONGS.map((s) => s.id).filter((id) => !placed.has(id))).toEqual([]);
  });

  it('gives every unit something to prove and, once staff reading is taught, a piece', () => {
    for (const [i, u] of PATH.entries()) {
      expect(u.proofs.length, u.unit.id).toBeGreaterThan(1);
      if (i >= 2) expect(u.learn, u.unit.id).toBeGreaterThan(0);
    }
  });
});
