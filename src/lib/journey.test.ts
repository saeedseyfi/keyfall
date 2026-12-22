import { describe, expect, it } from 'vitest';
import { LESSONS } from '../content/course';
import { PATH, pathOf } from '../content/path';
import { skillById } from '../content/skills';
import {
  GOOD_DAYS,
  MARKS,
  addRun,
  currentUnit,
  gradeOf,
  keepPlan,
  lessonStatus,
  marksFor,
  nextLesson,
  pieceStatus,
  planDay,
  proofStatus,
  runOfDrill,
  runOfTake,
  satToday,
  sitTest,
  skillState,
  testOf,
  toFilm,
  unitStatus,
  type JourneyState,
} from './journey';
import type { Look, View } from './video/views';

const empty = (): JourneyState => ({ lessons: {}, runs: {}, signed: {}, checks: {}, looks: [] });
const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n, 12)).toISOString().slice(0, 10);
const GOOD = { score: 0.95, good: true };
const BAD = { score: 0.4, good: false };

function run(s: JourneyState, id: string, r: { score: number; good: boolean }, on: string): JourneyState {
  return { ...s, runs: { ...s.runs, [id]: addRun(s.runs[id], r, on) } };
}
const finish = (s: JourneyState, lesson: string): JourneyState => ({ ...s, lessons: { ...s.lessons, [lesson]: { stars: 2 } } });

const [keyboard, rhythm, reading] = PATH;
const lesson = (id: string) => LESSONS.find((l) => l.id === id)!;

describe('proving', () => {
  const white = keyboard.proofs[0];

  it('takes a good run on three different days', () => {
    let s = finish(finish(empty(), 'find-c'), 'white-keys');
    expect(proofStatus(s, white)).toMatchObject({ state: 'learning', days: 0 });
    for (let i = 0; i < 5; i++) s = run(s, 'keys-white', GOOD, day(0));
    expect(proofStatus(s, white)).toMatchObject({ state: 'learning', days: 1 });
    s = run(s, 'keys-white', BAD, day(1));
    s = run(s, 'keys-white', GOOD, day(2));
    expect(proofStatus(s, white).days).toBe(2);
    s = run(s, 'keys-white', GOOD, day(5));
    expect(proofStatus(s, white)).toMatchObject({ state: 'proven', due: day(12) });
  });

  it('comes back later each time it is still there', () => {
    let s = finish(empty(), 'white-keys');
    for (const d of [0, 1, 2, 9]) s = run(s, 'keys-white', GOOD, day(d));
    expect(proofStatus(s, white).due).toBe(day(9 + 14));
  });

  it('needs every exercise of a proof right at least once', () => {
    const rests = rhythm.proofs.find((p) => p.id === 'rests')!;
    let s = finish(empty(), 'rests');
    for (const d of [0, 1, 2]) s = run(s, 'tap-2', GOOD, day(d));
    expect(proofStatus(s, rests)).toMatchObject({ state: 'learning', days: 3, left: ['ex-rests'] });
    s = run(s, 'ex-rests', GOOD, day(2));
    expect(proofStatus(s, rests).state).toBe('proven');
  });

  it('can be signed off by a teacher', () => {
    const s = { ...finish(empty(), 'white-keys'), signed: { 'white-keys': day(3) } };
    expect(proofStatus(s, white)).toMatchObject({ state: 'proven', signed: day(3) });
  });

  it('leaves what the app can’t hear to the teacher, whatever the runs show', () => {
    const state = (id: string) => skillState(s, skillById(id)!, () => false);
    let s = empty();
    expect(state('tech.balance')).toBe('ahead');
    s = finish(finish(s, 'hairpins'), 'pedal');
    for (const d of [0, 1, 2]) s = run(run(s, 'ex-balance', GOOD, day(d)), 'canon-in-c', GOOD, day(d));
    expect(state('tech.balance')).toBe('teacher');
    expect(state('tech.pedal')).toBe('teacher');
    expect(skillState(s, skillById('tech.pedal')!, () => true)).toBe('proven');
    s = { ...s, signed: { balance: day(3) } };
    expect(state('tech.balance')).toBe('proven');
  });
});

describe('opening lessons and units', () => {
  it('opens the first lesson only', () => {
    const s = empty();
    expect(LESSONS.filter((l) => lessonStatus(s, l).state === 'open').map((l) => l.id)).toEqual(['find-c']);
  });

  it('holds a lesson until what the ones before it teach has been right once', () => {
    let s = finish(finish(empty(), 'find-c'), 'white-keys');
    expect(lessonStatus(s, lesson('beat'))).toMatchObject({ state: 'locked', needs: { proof: { id: 'white-keys' } } });
    s = run(s, 'keys-white', BAD, day(0));
    expect(lessonStatus(s, lesson('beat')).state).toBe('locked');
    s = run(s, 'keys-white', GOOD, day(0));
    expect(lessonStatus(s, lesson('beat')).state).toBe('open');
  });

  it('keeps the next unit shut until everything is proven and the test is passed', () => {
    let s = empty();
    for (const l of keyboard.unit.lessons) s = finish(s, l.id);
    for (const d of [0, 1]) for (const p of keyboard.proofs) for (const i of p.items) s = run(s, i, GOOD, day(d));
    expect(unitStatus(s, keyboard)).toMatchObject({ state: 'open', proven: 0, asked: 3 });
    for (const p of keyboard.proofs) for (const i of p.items) s = run(s, i, GOOD, day(2));
    expect(unitStatus(s, keyboard).state).toBe('ready');
    expect(unitStatus(s, rhythm).state).toBe('locked');
    s = { ...s, checks: { keyboard: sitTest(s, keyboard, MARKS.pass - 1, day(2)) } };
    expect(unitStatus(s, rhythm).state).toBe('locked');
    expect(lessonStatus(s, lesson('quarter-notes'))).toMatchObject({ state: 'locked', needs: { unit: { unit: { id: 'keyboard' } } } });
    // One go a day, so that what it showed is practised in between.
    const offered = (n: number) => planDay(s, { today: day(n), minutes: 20 }).some((b) => b.kind === 'test');
    expect([offered(2), offered(3)]).toEqual([false, true]);
    expect([satToday(s, keyboard, day(2)), satToday(s, keyboard, day(3))]).toEqual([true, false]);
    s = { ...s, checks: { keyboard: sitTest(s, keyboard, MARKS.pass, day(3)) } };
    expect(satToday(s, keyboard, day(3))).toBe(false);
    expect(s.checks.keyboard).toEqual({ on: day(3), marks: 100, best: 100, passed: day(3) });
    expect(unitStatus(s, keyboard).state).toBe('passed');
    expect(currentUnit(s)).toBe(rhythm);
    expect(nextLesson(s)?.id).toBe('quarter-notes');
  });

  it('lets a player who knows a unit already test out of it, with a distinction', () => {
    const s = empty();
    expect(sitTest(s, keyboard, MARKS.distinction - 1, day(0)).passed).toBeUndefined();
    expect(sitTest(s, keyboard, MARKS.distinction, day(0)).passed).toBe(day(0));
  });
});

describe('judging runs', () => {
  const take = { accuracy: 0.95, tempo: 1, breaks: 0, touch: {} };

  it('asks for nine notes in ten, in time and without stopping', () => {
    expect(runOfTake(take, 'exercise').good).toBe(true);
    expect(runOfTake({ ...take, accuracy: 0.89 }, 'exercise').good).toBe(false);
    expect(runOfTake({ ...take, tempo: 0.8 }, 'exercise').good).toBe(false);
    expect(runOfTake({ ...take, breaks: 1 }, 'exercise').good).toBe(false);
    expect(runOfTake({ ...take, breaks: 1 }, 'piece').good).toBe(true);
    expect(runOfTake({ ...take, breaks: 2 }, 'piece').good).toBe(false);
    expect(runOfTake({ ...take, rhythm: { right: 36, total: 40 } }, 'exercise').good).toBe(true);
    expect(runOfTake({ ...take, rhythm: { right: 35, total: 40 } }, 'exercise').good).toBe(false);
    expect(runOfTake({ ...take, rhythm: { right: 4, total: 5 } }, 'exercise').good).toBe(true);
    const misread = { beats: 2, written: 'note' as const, long: false, at: 0 };
    expect(runOfTake({ ...take, rhythm: { right: 38, total: 40, misread } }, 'exercise').good).toBe(false);
  });

  it('asks for the marks of a piece that has them', () => {
    expect(runOfTake({ ...take, touch: { dynamics: { right: 1, total: 4 } } }, 'exercise').good).toBe(false);
    expect(runOfTake({ ...take, touch: { dynamics: { right: 3, total: 4 } } }, 'exercise').good).toBe(true);
  });

  it('asks a sight-reader to keep going more than to be right', () => {
    expect(runOfTake({ ...take, accuracy: 0.82, tempo: 0.65 }, 'sight').good).toBe(true);
    expect(runOfTake({ ...take, accuracy: 0.82, tempo: 0.65, breaks: 2 }, 'sight').good).toBe(false);
  });

  it('asks more of drills that can be guessed', () => {
    expect(runOfDrill('ear', 6 / 8).good).toBe(false);
    expect(runOfDrill('ear', 7 / 8).good).toBe(true);
    expect(runOfDrill('tap', 3 / 4).good).toBe(true);
  });
});

describe('tests', () => {
  it('always come to 150 marks, whatever a unit has', () => {
    for (const u of PATH) {
      for (let seed = 1; seed < 6; seed++) {
        const items = testOf(empty(), u, seed);
        expect(items.reduce((sum, i) => sum + i.max, 0), u.unit.id).toBe(MARKS.total);
        expect(items.reduce((sum, i) => sum + marksFor(i, 1), 0)).toBe(MARKS.total);
        expect(new Set(items.map((i) => i.activity)).size).toBe(items.length);
      }
    }
  });

  it('weigh pieces most, as ABRSM does, and cover the whole stage at its end', () => {
    const items = testOf(empty(), PATH[PATH.length - 1], 3);
    expect(testOf(empty(), PATH[PATH.length - 2], 3).filter((i) => i.part === 'piece')).toHaveLength(1);
    const marks = (part: string) => items.filter((i) => i.part === part).reduce((sum, i) => sum + i.max, 0);
    expect(marks('piece')).toBe(90);
    expect(marks('technique')).toBe(21);
    expect(items.filter((i) => i.part === 'piece')).toHaveLength(3);
  });

  it('asks for a piece the player has learned', () => {
    let s = empty();
    for (const d of [0, 1, 2]) s = run(s, 'lightly-row', GOOD, day(d));
    for (let seed = 1; seed < 9; seed++) expect(testOf(s, reading, seed).filter((i) => i.part === 'piece').map((i) => i.activity)).toEqual(['lightly-row']);
  });

  it('are graded like the exams', () => {
    expect([99, 100, 120, 130].map(gradeOf)).toEqual([null, 'Pass', 'Merit', 'Distinction']);
  });
});

describe('today', () => {
  it('starts with the first lesson', () => {
    expect(planDay(empty(), { today: day(0), minutes: 20 }).map((b) => b.id)).toEqual(['lesson-find-c']);
  });

  it('warms up, films, then brings one new lesson', () => {
    let s = finish(finish(empty(), 'find-c'), 'white-keys');
    s = run(s, 'keys-white', GOOD, day(0));
    const blocks = planDay(s, { today: day(1), minutes: 20 });
    expect(blocks.map((b) => b.id)).toEqual(['prove-white-keys', 'video', 'lesson-beat']);
    // Right today already: nothing more to show until tomorrow.
    expect(planDay(run(s, 'keys-white', GOOD, day(1)), { today: day(1), minutes: 20 }).map((b) => b.id)).toEqual(['video', 'lesson-beat']);
  });

  it('leaves out what is done today', () => {
    const s = finish(empty(), 'find-c');
    expect(planDay(s, { today: day(0), minutes: 20, done: ['lesson-white-keys', 'video'] })).toEqual([]);
  });

  it('keeps the plan through the day, and goes on with what has opened when time is left', () => {
    let s = empty();
    const at = { today: day(0), minutes: 20 };
    let plan = keepPlan(null, s, at);
    expect(plan.blocks.map((b) => b.id)).toEqual(['lesson-find-c']);
    s = finish(s, 'find-c');
    expect(keepPlan(plan, s, at)).toBe(plan);
    plan = keepPlan({ ...plan, blocks: plan.blocks.map((b) => ({ ...b, done: true })) }, s, at);
    expect(plan.blocks.map((b) => [b.id, !!b.done])).toEqual([
      ['lesson-find-c', true],
      ['video', false],
      ['lesson-white-keys', false],
    ]);
    // Enough for one day.
    s = finish(s, 'white-keys');
    plan = { ...plan, blocks: plan.blocks.map((b) => ({ ...b, done: true, minutes: 10 })) };
    expect(keepPlan(plan, s, at)).toBe(plan);
    expect(keepPlan(plan, s, { ...at, today: day(1) }).on).toBe(day(1));
  });

  const look = (n: number, view: View, fix: string[] = []): Look => ({ on: day(n), view, good: [], fix });

  it('films what has been taught, never filmed first and what needs fixing more often', () => {
    let s = finish(empty(), 'find-c');
    const film = (n: number) => planDay(s, { today: day(n), minutes: 20 }).flatMap((b) => (b.kind === 'video' ? [b.view] : []))[0];
    expect(film(0)).toBe('body');
    expect(planDay(s, { today: day(0), minutes: 20, film: false }).some((b) => b.kind === 'video')).toBe(false);
    for (const l of keyboard.unit.lessons) s = finish(s, l.id);
    s = { ...s, looks: [look(0, 'body')] };
    expect(film(2)).toBeUndefined();
    expect(film(3)).toBe('right');
    s = { ...s, looks: [...s.looks, look(3, 'right', ['wrist-high']), look(6, 'left')] };
    // The right hand waited less long than the body, but it has something to change.
    expect(film(9)).toBe('right');
    // Passed over, a view stays due, but not on the days right after.
    s = { ...s, looks: [...s.looks, { ...look(9, 'right'), skipped: true }] };
    expect(film(10)).toBeUndefined();
    expect(film(12)).toBe('right');
  });

  it('takes three right films on different days as shown, until one is off again', () => {
    let s = empty();
    for (const l of keyboard.unit.lessons) s = finish(s, l.id);
    const posture = { id: 'tech.posture', judge: 'teacher' };
    const hands = { id: 'tech.hand-shape', judge: 'teacher' };
    const state = (skill: typeof posture) => skillState(s, skill, () => false);
    s = { ...s, looks: [look(0, 'body'), look(0, 'body'), look(3, 'body')] };
    expect(state(posture)).toBe('teacher');
    s = { ...s, looks: [...s.looks, look(6, 'body')] };
    expect(state(posture)).toBe('filmed');
    expect(skillState(s, posture, () => true)).toBe('proven');
    for (const v of ['right', 'left'] as const) {
      expect(state(hands)).toBe('teacher');
      s = { ...s, looks: [...s.looks, look(9, v), look(12, v), look(15, v)] };
    }
    expect(state(hands)).toBe('filmed');
    // All settled, a film a week is enough.
    expect(toFilm(s, day(21))).toBe(null);
    expect(toFilm(s, day(22))).toBe('body');
    s = { ...s, looks: [...s.looks, look(22, 'body', ['seat-high'])] };
    expect(state(posture)).toBe('teacher');
  });

  /** A learner who follows each day's plan; `right` says whether a run comes out well. */
  function follow(right: (d: number) => boolean, days: number) {
    let s = empty();
    const opened: Record<string, number> = {};
    const lengths: number[] = [];
    for (let d = 0; d < days && currentUnit(s); d++) {
      opened[currentUnit(s)!.unit.id] ??= d;
      const blocks = planDay(s, { today: day(d), minutes: 20 });
      lengths.push(blocks.reduce((sum, b) => sum + b.minutes, 0));
      for (const b of blocks) {
        if (b.kind === 'lesson') s = finish(s, b.lesson);
        else if (b.kind === 'prove') for (const i of b.items) s = run(s, i, right(d) ? GOOD : BAD, day(d));
        else if (b.kind === 'piece') s = run(s, b.piece, right(d) ? GOOD : BAD, day(d));
        else if (b.kind === 'video') s = { ...s, looks: [...s.looks, look(d, b.view)] };
        else {
          const u = pathOf(b.unit)!;
          const marks = testOf(s, u, d).reduce((sum, i) => sum + marksFor(i, right(d) ? 0.9 : 0.5), 0);
          s = { ...s, checks: { ...s.checks, [b.unit]: sitTest(s, u, marks, day(d)) } };
        }
      }
    }
    return { s, opened, lengths };
  }

  it('takes a good learner through the whole path in months, never days', () => {
    const { s, opened, lengths } = follow(() => true, 400);
    expect(currentUnit(s)).toBeUndefined();
    const starts = PATH.map((u) => opened[u.unit.id]);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1], PATH[i].unit.id).toBeGreaterThanOrEqual(GOOD_DAYS);
    expect(starts[starts.length - 1]).toBeGreaterThan(70);
    expect(starts[starts.length - 1]).toBeLessThan(200);
    expect(Math.max(...lengths)).toBeLessThan(32);
    for (const u of PATH) for (const p of u.proofs) expect(proofStatus(s, p).state, p.id).toBe('proven');
  });

  it('takes a learner who gets it right one day in three further along, more slowly', () => {
    const quick = follow(() => true, 400).opened;
    const slow = follow((d) => d % 3 === 0, 400).opened;
    expect(slow.reading).toBeGreaterThan(1.5 * quick.reading);
    expect(slow.touch).toBeDefined();
  });

  it('never opens the next unit for a learner who gets nothing right', () => {
    const { s, opened } = follow(() => false, 60);
    expect(Object.keys(opened)).toEqual(['keyboard']);
    expect(nextLesson(s)?.id).toBe('beat');
    expect(pieceStatus(s, 'lightly-row', reading).state).toBe('waiting');
  });
});
