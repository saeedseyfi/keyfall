import { describe, expect, it } from 'vitest';
import { LESSONS } from '../content/course';
import { readPiece, setOwn } from '../content/own';
import { PATH, pathOf } from '../content/path';
import { skillById } from '../content/skills';
import {
  GOOD_TIMES,
  MARKS,
  currentUnit,
  gradeOf,
  isLearned,
  keepPlan,
  learnedOn,
  lessonStatus,
  marksFor,
  nextLesson,
  pieceStatus,
  planDay,
  proofStatus,
  runOfDrill,
  runOfTake,
  setStatus,
  sitTest,
  skillState,
  testOf,
  toFilm,
  toMend,
  unitStatus,
  withMore,
  withPiece,
  withRun,
  withVisit,
  withoutPiece,
  type Block,
  type CheckItem,
  type DayPlan,
  type JourneyState,
} from './journey';
import { rng } from './music/generate';
import type { Look, View } from './video/views';

const empty = (): JourneyState => ({ lessons: {}, runs: {}, signed: {}, checks: {}, looks: [] });
const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n, 12)).toISOString().slice(0, 10);
const GOOD = { score: 0.95, good: true };
const BAD = { score: 0.4, good: false };

const run = withRun<JourneyState>;
const finish = (s: JourneyState, lesson: string): JourneyState => ({ ...s, lessons: { ...s.lessons, [lesson]: { stars: 2 } } });
/** The same with something else played before it, so that it counts again. */
const again = (s: JourneyState, id: string, on: string) => run(withVisit(s, 'something else', on), id, GOOD, on);

const [keyboard, rhythm, reading] = PATH;
const lesson = (id: string) => LESSONS.find((l) => l.id === id)!;

describe('learning', () => {
  const white = keyboard.proofs[0];
  const start = () => finish(finish(empty(), 'find-c'), 'white-keys');

  it('takes three good runs with something else played in between, all on one day if the player likes', () => {
    let s = start();
    expect(proofStatus(s, white)).toMatchObject({ state: 'learning', times: 0 });
    // Over and over, the same run is only one.
    for (let i = 0; i < 5; i++) s = run(s, 'keys-white', GOOD, day(0));
    expect(proofStatus(s, white)).toMatchObject({ state: 'learning', times: 1 });
    s = run(s, 'notes-high', GOOD, day(0));
    s = run(s, 'keys-white', BAD, day(0));
    expect(proofStatus(s, white).times).toBe(1);
    s = run(s, 'keys-white', GOOD, day(0));
    expect(proofStatus(s, white).times).toBe(2);
    s = again(s, 'keys-white', day(0));
    expect(proofStatus(s, white)).toMatchObject({ state: 'learned', times: 3, days: 1, due: day(1) });
    expect(learnedOn(s, white.id, white.items)).toBe(day(0));
  });

  it('is proven once it was right on three different days', () => {
    let s = start();
    for (const d of [0, 2]) s = run(s, 'keys-white', GOOD, day(d));
    expect(proofStatus(s, white)).toMatchObject({ state: 'learning', times: 2, days: 2 });
    s = run(s, 'keys-white', GOOD, day(5));
    expect(proofStatus(s, white)).toMatchObject({ state: 'proven', due: day(12) });
  });

  it('counts each good day of progress from before runs were counted as one', () => {
    const old = { good: [day(0), day(1)], last: { on: day(1), score: 1, good: true }, tries: 9 };
    let s: JourneyState = { ...start(), runs: { 'keys-white': old } };
    expect(proofStatus(s, white)).toMatchObject({ state: 'learning', times: 2 });
    s = run(s, 'keys-white', GOOD, day(1));
    expect(proofStatus(s, white)).toMatchObject({ state: 'learned', times: 3, days: 2 });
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
    expect(proofStatus(s, rests)).toMatchObject({ state: 'learning', times: 3, days: 3, left: ['ex-rests'] });
    s = run(s, 'ex-rests', GOOD, day(2));
    expect(proofStatus(s, rests).state).toBe('proven');
    // Each exercise counts, so two of them played in turn soon learn what they stand for.
    let one = finish(empty(), 'rests');
    for (const id of ['tap-2', 'ex-rests', 'tap-2']) one = run(one, id, GOOD, day(0));
    expect(proofStatus(one, rests).state).toBe('learned');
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

  it('keeps the next unit shut until everything is learned and the test is passed, however many days that takes', () => {
    let s = empty();
    for (const l of keyboard.unit.lessons) s = finish(s, l.id);
    const round = () => {
      for (const p of keyboard.proofs) for (const i of p.items) s = again(s, i, day(0));
    };
    round();
    round();
    expect(unitStatus(s, keyboard)).toMatchObject({ state: 'open', asked: 3 });
    expect(unitStatus(s, keyboard).learned).toBeLessThan(3);
    round();
    expect(unitStatus(s, keyboard)).toMatchObject({ state: 'ready', learned: 3 });
    expect(unitStatus(s, rhythm).state).toBe('locked');
    const items = testOf(s, keyboard, 1);
    const sit = (share: (i: CheckItem) => number) => sitTest(s, keyboard, items, items.map((i) => marksFor(i, share(i))), day(0));
    const offered = () => planDay(s, { today: day(0), minutes: 20, film: false }).map((b) => b.id);
    expect(offered()).toContain('test-keyboard');

    // Not passed, it asks for what went wrong, and opens again as soon as that has been right.
    const [weak] = items;
    s = { ...s, checks: { keyboard: sit((i) => (i === weak ? 0.1 : i.part === weak.part ? 0.6 : 0.9)) } };
    expect(s.checks.keyboard.passed).toBeUndefined();
    expect(toMend(s, keyboard)).toEqual(items.filter((i) => i.part === weak.part).map((i) => i.activity));
    expect(unitStatus(s, rhythm).state).toBe('locked');
    expect(lessonStatus(s, lesson('quarter-notes'))).toMatchObject({ state: 'locked', needs: { unit: { unit: { id: 'keyboard' } } } });
    expect(offered()[0]).toBe('mend-keyboard');
    expect(offered()).not.toContain('test-keyboard');
    for (const id of toMend(s, keyboard)) s = run(run(s, id, BAD, day(0)), id, GOOD, day(0));
    expect(toMend(s, keyboard)).toEqual([]);
    expect(offered()).toContain('test-keyboard');

    s = { ...s, checks: { keyboard: sit(() => 1) } };
    expect(s.checks.keyboard).toEqual({ on: day(0), marks: 150, best: 150, passed: day(0) });
    expect(unitStatus(s, keyboard).state).toBe('passed');
    expect(currentUnit(s)).toBe(rhythm);
    expect(nextLesson(s)?.id).toBe('quarter-notes');
  });

  it('lets a player who knows a unit already test out of it, with a distinction', () => {
    const s = empty();
    const sat = (marks: number) => sitTest(s, keyboard, [{ activity: 'keys-white', part: 'reading', max: 150 }], [marks], day(0));
    expect(sat(MARKS.distinction - 1)).toMatchObject({ marks: 129, left: ['keys-white'] });
    expect(sat(MARKS.distinction - 1).passed).toBeUndefined();
    expect(sat(MARKS.distinction)).toEqual({ on: day(0), marks: 130, best: 130, passed: day(0) });
  });

  it('always leaves something to mend when a test isn’t passed', () => {
    let s = empty();
    for (const u of PATH) for (let seed = 1; seed < 4; seed++) {
      const items = testOf(s, u, seed);
      for (const share of [0.6, 0.66, 0.86]) {
        const check = sitTest(s, u, items, items.map((i) => Math.floor(i.max * share)), day(0));
        expect(check.passed || check.left!.length, `${u.unit.id} ${share}`).toBeTruthy();
      }
    }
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
    for (let i = 0; i < GOOD_TIMES; i++) s = again(s, 'lightly-row', day(0));
    for (let seed = 1; seed < 9; seed++) expect(testOf(s, reading, seed).filter((i) => i.part === 'piece').map((i) => i.activity)).toEqual(['lightly-row']);
  });

  it('are graded like the exams', () => {
    expect([99, 100, 120, 130].map(gradeOf)).toEqual([null, 'Pass', 'Merit', 'Distinction']);
  });
});

describe('today', () => {
  const ids = (blocks: Block[]) => blocks.map((b) => b.id);
  const allDone = (plan: DayPlan): DayPlan => ({ ...plan, blocks: plan.blocks.map((b) => ({ ...b, done: true })) });

  it('starts with the first lesson', () => {
    expect(ids(planDay(empty(), { today: day(0), minutes: 20 }))).toEqual(['lesson-find-c']);
  });

  it('films first, warms up, then brings one new lesson', () => {
    let s = finish(finish(empty(), 'find-c'), 'white-keys');
    s = run(s, 'keys-white', GOOD, day(0));
    expect(ids(planDay(s, { today: day(1), minutes: 20 }))).toEqual(['video', 'prove-white-keys', 'lesson-beat']);
  });

  it('asks again for what was right today, once something else has come in between', () => {
    let s = finish(finish(empty(), 'find-c'), 'white-keys');
    s = run(s, 'keys-white', GOOD, day(0));
    const at = { today: day(0), minutes: 20, film: false };
    expect(ids(planDay(s, at))).toEqual(['lesson-beat', 'prove-white-keys']);
    s = withVisit(finish(s, 'beat'), 'lesson-beat', day(0));
    expect(ids(planDay(s, at))[0]).toBe('prove-white-keys');
  });

  it('keeps the plan as it is worked through, and goes on with another set until the goal is reached', () => {
    let s = empty();
    const at = { today: day(0), minutes: 20 };
    let plan = keepPlan(null, s, at);
    expect(ids(plan.blocks)).toEqual(['lesson-find-c']);
    s = finish(s, 'find-c');
    expect(keepPlan(plan, s, at, 8)).toBe(plan);
    plan = keepPlan(allDone(plan), s, at, 8);
    expect(plan.blocks.map((b) => [b.id, !!b.done])).toEqual([
      ['lesson-find-c', true],
      ['video~2', false],
      ['lesson-white-keys~2', false],
    ]);
    // The goal is reached: no more, unless the player wants to go on.
    s = { ...finish(s, 'white-keys'), looks: [look(0, 'body')] };
    plan = allDone(plan);
    expect(keepPlan(plan, s, at, 19)).toBe(plan);
    expect(ids(withMore(plan, s, at).blocks).slice(3)).toEqual(['prove-white-keys~3']);
    expect(keepPlan(plan, s, { ...at, today: day(1) }, 0).on).toBe(day(1));
  });

  it('puts the pieces the teacher set after the warm-up, one in every set until it is learned, then brings them back', () => {
    const pieces = ['One', 'Two'].map((title) => {
      const r = readPiece(`${title}\nR: C4q D4 E4h`);
      if ('problem' in r) throw new Error(r.problem);
      return r.piece;
    });
    setOwn(pieces);
    const [one, two] = pieces.map((p) => `piece-${p.id}`);
    let s: JourneyState = { ...again(finish(finish(empty(), 'find-c'), 'white-keys'), 'keys-white', day(0)), teacher: { pieces: [pieces[0]] } };
    s = withVisit(s, 'something else', day(0));
    const at = { today: day(0), minutes: 20, film: false };
    expect(ids(planDay(s, at))).toEqual(['prove-white-keys', one, 'lesson-beat']);
    // Its rounds take their time each day, however often it was played before.
    const minutesOf = (x: JourneyState) => planDay(x, at).find((b) => b.id === one)!.minutes;
    const begun = withVisit(again(s, pieces[0].id, day(-1)), 'something else', day(0));
    expect(minutesOf(begun)).toBe(8);
    expect(minutesOf({ ...begun, rounds: { [pieces[0].id]: { [day(-1)]: ['first', 'first', 'first'] } } })).toBe(8);
    expect(minutesOf({ ...begun, rounds: { [pieces[0].id]: { [day(0)]: ['first', 'later', 'first'] } } })).toBe(3);
    // With no time for both, they take turns.
    s = { ...s, teacher: { pieces } };
    const sets = [1, 2, 3].map((set) => ids(planDay(s, { ...at, set })).map((id) => id.replace(/~\d$/, '')));
    for (const x of sets) expect(x.filter((id) => id === one || id === two).length).toBe(1);
    expect(sets[1]).toContain(sets[0].includes(one) ? two : one);
    expect(sets[2]).toEqual(sets[0]);
    expect(ids(planDay(s, { ...at, minutes: 45 }))).toEqual(expect.arrayContaining([one, two, 'lesson-beat']));
    // Learned like any other piece, it comes back for review.
    const { id } = pieces[0];
    s = { ...s, teacher: { pieces: [pieces[0]] } };
    for (let i = 0; i < GOOD_TIMES; i++) s = again(s, id, day(0));
    expect(setStatus(s, id)).toMatchObject({ state: 'learned', times: GOOD_TIMES, due: day(1) });
    expect(s.learned?.[id]).toBe(day(0));
    expect(ids(planDay(s, at)).some((b) => b.includes(id))).toBe(false);
    expect(ids(planDay(s, { ...at, today: day(1), minutes: 45 }))).toContain(`review-${id}`);
    setOwn([]);
  });

  it('puts a piece just set next in the day’s plan, and takes it out again', () => {
    const plan: DayPlan = {
      on: day(0),
      blocks: [
        { id: 'piece-p', kind: 'piece', piece: 'p', minutes: 8, done: true },
        { id: 'lesson-beat', kind: 'lesson', lesson: 'beat', minutes: 8 },
        { id: 'review-p', kind: 'prove', title: 'P', items: ['p'], minutes: 3 },
      ],
    };
    const set = withPiece(plan, 'p');
    expect(set.blocks.map((b) => [b.kind, !!b.done])).toEqual([['piece', true], ['piece', false], ['lesson', false]]);
    expect(new Set(ids(set.blocks)).size).toBe(3);
    expect(ids(withoutPiece(set, 'p').blocks)).toEqual(['lesson-beat']);
    // After the day's practice it comes last, in the set just done.
    const done = withPiece({ ...allDone(plan), blocks: allDone(plan).blocks.map((b) => ({ ...b, set: 2 })) }, 'q');
    expect(done.blocks.at(-1)).toMatchObject({ kind: 'piece', piece: 'q', set: 2 });
    expect(done.blocks.filter((b) => !b.done).length).toBe(1);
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

  /** A learner who practises set after set, `perDay` of them a day; `right` says whether the runs of a set come out well. */
  function follow(right: (set: number) => boolean, sets: number, perDay = 1) {
    let s = empty();
    /** The sets practised before each unit opened, and the day it did. */
    const opened: Record<string, number> = {};
    const openedOn: Record<string, number> = {};
    const minutes: number[] = [];
    let plan: DayPlan | null = null;
    let n = 0;
    for (; n < sets && currentUnit(s); n++) {
      const d = Math.floor(n / perDay);
      const at = { today: day(d), minutes: 20 };
      const u = currentUnit(s)!;
      opened[u.unit.id] ??= n;
      openedOn[u.unit.id] ??= d;
      plan = plan && plan.on === at.today ? withMore(plan, s, at) : keepPlan(plan, s, at);
      const blocks = plan.blocks.filter((b) => !b.done);
      expect(blocks.length, `something to practise in set ${n + 1}, ${u.unit.id}`).toBeGreaterThan(0);
      minutes.push(blocks.reduce((sum, b) => sum + b.minutes, 0));
      const result = right(n) ? GOOD : BAD;
      for (const b of blocks) {
        if (b.kind === 'lesson') s = withVisit(finish(s, b.lesson), b.id, day(d));
        else if (b.kind === 'prove') for (const i of b.items) s = run(s, i, result, day(d));
        else if (b.kind === 'piece') s = run(s, b.piece, result, day(d));
        else if (b.kind === 'video') s = { ...s, looks: [...s.looks, look(d, b.view)] };
        else {
          const sat = pathOf(b.unit)!;
          const items = testOf(s, sat, n);
          s = { ...s, checks: { ...s.checks, [b.unit]: sitTest(s, sat, items, items.map((i) => marksFor(i, right(n) ? 0.9 : 0.5)), day(d)) } };
        }
      }
      plan = allDone(plan);
    }
    return { s, opened, openedOn, minutes, sets: n };
  }

  it('takes a good learner through the whole path by practice alone, as much of it in few days as in many', () => {
    const daily = follow(() => true, 400);
    const quick = follow(() => true, 400, 4);
    for (const { s, minutes } of [daily, quick]) {
      expect(currentUnit(s)).toBeUndefined();
      expect(Math.max(...minutes)).toBeLessThan(36);
      for (const u of PATH) for (const p of u.proofs) expect(isLearned(proofStatus(s, p)), p.id).toBe(true);
    }
    // The practice decides, not the calendar.
    expect(quick.sets).toBeLessThan(1.25 * daily.sets);
    expect(quick.sets).toBeGreaterThan(daily.sets / 1.25);
    const starts = PATH.map((u) => quick.opened[u.unit.id]);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1], PATH[i].unit.id).toBeGreaterThanOrEqual(GOOD_TIMES);
  });

  it('takes a learner who gets it right one set in three further along, with more practice', () => {
    const rand = rng(7);
    const luck = Array.from({ length: 400 }, () => rand() < 1 / 3);
    const quick = follow(() => true, 400).opened;
    const slow = follow((n) => luck[n], 400).opened;
    expect(slow.reading).toBeGreaterThan(1.5 * quick.reading);
    expect(slow.touch).toBeDefined();
  });

  it('never opens the next unit for a learner who gets nothing right', () => {
    const { s, opened } = follow(() => false, 60, 3);
    expect(Object.keys(opened)).toEqual(['keyboard']);
    expect(nextLesson(s)?.id).toBe('beat');
    expect(pieceStatus(s, 'lightly-row', reading).state).toBe('waiting');
  });
});
