// The rules of the path (content/path.ts): what counts as a good run, when something is
// learned and when it is proven, when lessons and units open, what a test asks and how it is
// marked, and what to practise now. What comes next opens by practice, never by waiting.
// Pure: dates come in as YYYY-MM-DD, so tests can walk through weeks.
import { activityById, partOf, type Activity, type Part } from '../content/activities';
import type { Lesson } from '../content/course';
import { PATH, type Proof, type UnitPath } from '../content/path';
import { allRight, type RoundLog } from './practice/rounds';
import type { TouchResult } from './practice/touch';
import type { Rhythm } from './takes/rhythm';
import type { Look, View } from './video/views';

/** Something is learned by this many good runs, with something else played between one and the next. */
export const GOOD_TIMES = 3;
/** It is proven once it was right on this many different days. */
export const GOOD_DAYS = 3;
/** Days until something learned comes back, by the days it was right on: longer each time it is still there. */
const BACK_AFTER = [1, 3, 7, 14, 30, 60];

/** What practice has shown of one activity. */
export interface Evidence {
  /** Days with a good run, oldest first. */
  good: string[];
  /** The last run: its day, its score from 0 to 1, and whether it was good. */
  last: { on: string; score: number; good: boolean };
  tries: number;
  /** Good runs, one a visit at most. Left out of progress from before they were counted, where each good day stands for one. */
  times?: number;
  /** The visit of the last good run. */
  visit?: number;
}

/** What is being played: a new visit starts with every change to something else, and every day. */
export interface Visit {
  /** The activity, or whatever else was done. */
  id: string;
  on: string;
  n: number;
}

export interface Run {
  /** From 0 to 1. */
  score: number;
  good: boolean;
}

/** A unit's test as last sat, and the day it was first passed. */
export interface Check {
  on: string;
  marks: number;
  best: number;
  passed?: string;
  /** Activities that lost too many marks, to play right before the test is sat again. */
  left?: string[];
}

/** The part of a player's progress the rules read. */
export interface JourneyState {
  lessons: Record<string, { stars: number }>;
  runs: Record<string, Evidence>;
  /** Proofs and pieces a teacher has signed off, with the day. */
  signed: Record<string, string>;
  checks: Record<string, Check>;
  /** Video checks, oldest first. */
  looks: Look[];
  visit?: Visit | null;
  /** The day each proof and piece was learned. */
  learned?: Record<string, string>;
  /** The pieces the player's teacher set (content/own.ts), and how their rounds went. */
  teacher?: { pieces: { id: string; title: string }[] };
  rounds?: Record<string, RoundLog>;
}

/** Good days kept of an activity: the first, which proved it, and the latest. */
const KEEP_DAYS = 12;

/** Good runs of an activity, those of one visit counted once. */
export const timesOf = (e: Evidence | undefined) => (e ? (e.times ?? e.good.length) : 0);

function addRun(old: Evidence | undefined, run: Run, on: string, visit: number): Evidence {
  const good = old?.good ?? [];
  const more = run.good && !good.includes(on) ? [...good, on] : good;
  return {
    good: more.length > KEEP_DAYS ? [...more.slice(0, GOOD_DAYS), ...more.slice(GOOD_DAYS - KEEP_DAYS)] : more,
    last: { on, score: run.score, good: run.good },
    tries: (old?.tries ?? 0) + 1,
    times: timesOf(old) + (run.good && old?.visit !== visit ? 1 : 0),
    visit: run.good ? visit : old?.visit,
  };
}

/** Notes what is being done now, so that a good run of something else counts again. */
export const withVisit = <S extends JourneyState>(s: S, id: string, on: string): S =>
  s.visit?.id === id && s.visit.on === on ? s : { ...s, visit: { id, on, n: (s.visit?.n ?? 0) + 1 } };

/** Progress after a run: what it shows of the activity, what it completes, and what a test sat before still asks for. */
export function withRun<S extends JourneyState>(before: S, id: string, run: Run, on: string): S {
  const s = withVisit(before, id, on);
  const runs = { ...s.runs, [id]: addRun(s.runs[id], run, on, s.visit!.n) };
  if (!run.good) return { ...s, runs };
  const learned = { ...s.learned };
  for (const a of askedOf(s)) if (a.items.includes(id) && !learned[a.id] && enough(runs, a.items)) learned[a.id] = on;
  const checks = Object.fromEntries(Object.entries(s.checks).map(([unit, c]) => [unit, c.left?.includes(id) ? { ...c, left: c.left.filter((x) => x !== id) } : c]));
  return { ...s, runs, learned, checks };
}

/** Whole days from one date to a later one. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

// Runs ------------------------------------------------------------------------------------

/** What a played take is judged by. */
export interface Played {
  accuracy: number;
  /** The tempo held over the written one. */
  tempo: number;
  /** Stops and goings back. */
  breaks: number;
  touch: TouchResult;
  /** The notes that came in time, and whether a length was misread throughout; left out where it can't be told. */
  rhythm?: Pick<Rhythm, 'right' | 'total' | 'misread'>;
}

/** Least share of right notes and of notes in time, and least tempo over the written one, for a good run. */
export const GOOD = { accuracy: 0.9, rhythm: 0.9, tempo: 0.85, touch: 0.6 };
/** Reading at sight asks for keeping going more than for every note. */
export const GOOD_SIGHT = { accuracy: 0.8, rhythm: 0.75, tempo: 0.6 };

/** Stops and goings back a good run may have: one in music, none in an exercise. */
export const breaksAllowed = (sort: 'piece' | 'exercise' | 'technique' | 'sight') => (sort === 'piece' || sort === 'sight' ? 1 : 0);

/** Notes that may come early or late in a good run: always one. */
export const unevenAllowed = (total: number, sort: 'piece' | 'exercise' | 'technique' | 'sight') =>
  Math.max(1, Math.floor((1 - (sort === 'sight' ? GOOD_SIGHT : GOOD).rhythm) * total + 1e-9));

/** Whether a take kept its rhythm well enough for a good run. At sight a length may be misread, if few notes have it. */
export function heldRhythm(r: Played['rhythm'], sort: 'piece' | 'exercise' | 'technique' | 'sight'): boolean {
  return !r || (r.total - r.right <= unevenAllowed(r.total, sort) && (sort === 'sight' || !r.misread));
}

export function touchShare(touch: TouchResult): number | null {
  const tallies = Object.values(touch).filter((t) => t !== undefined);
  const total = tallies.reduce((s, t) => s + t.total, 0);
  return total ? tallies.reduce((s, t) => s + t.right, 0) / total : null;
}

/** A take as a run: its score runs from 1, faultless, to 0 at half the notes wrong or out of time, less for breaks, a slow tempo and marks ignored. */
export function runOfTake(p: Played, sort: 'piece' | 'exercise' | 'technique' | 'sight'): Run {
  const least = sort === 'sight' ? GOOD_SIGHT : GOOD;
  const touch = touchShare(p.touch);
  const slow = Math.max(0, least.tempo - p.tempo);
  const uneven = p.rhythm ? 1 - p.rhythm.right / p.rhythm.total : 0;
  const score = 1 - 2 * (1 - p.accuracy) - 2 * uneven - Math.min(0.3, 0.07 * p.breaks) - Math.min(0.3, slow) - (touch === null ? 0 : 0.15 * (1 - touch));
  return {
    score: Math.max(0, Math.min(1, score)),
    good:
      p.accuracy >= least.accuracy &&
      heldRhythm(p.rhythm, sort) &&
      p.tempo >= least.tempo &&
      p.breaks <= breaksAllowed(sort) &&
      (sort === 'sight' || touch === null || touch >= GOOD.touch),
  };
}

/** Least share right for a good run of a drill: guessing passes a two-way ear question half the time, so those need nearly all. */
export function runOfDrill(kind: Activity['kind'], share: number): Run {
  const least = kind === 'ear' ? 0.85 : kind === 'keys' || kind === 'notes' ? 0.9 : 0.75;
  return { score: share, good: share >= least - 1e-9 };
}

/** Questions a drill asks. */
export function countFor(kind: Activity['kind']): number {
  return kind === 'ear' ? 8 : kind === 'keys' || kind === 'notes' ? 12 : 4;
}

// Proofs, units and lessons ---------------------------------------------------------------

export interface ProofStatus {
  /** What is learned opens the next step. Right on enough days, it is proven. */
  state: 'waiting' | 'learning' | 'learned' | 'proven';
  /** Good runs, with something else played in between. */
  times: number;
  /** Different days with a good run. */
  days: number;
  /** Activities without a good run yet. */
  left: string[];
  /** Once learned: the day it comes back. */
  due?: string;
  signed?: string;
}

/** Whether something is learned, and so proven or on the way to it. */
export const isLearned = (status: ProofStatus) => status.state === 'learned' || status.state === 'proven';

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

const timesIn = (runs: JourneyState['runs'], items: string[]) => items.reduce((n, i) => n + timesOf(runs[i]), 0);

/** Whether these activities have been right often enough to be learned, each of them at least once. */
const enough = (runs: JourneyState['runs'], items: string[]) => items.every((i) => runs[i]?.good.length) && timesIn(runs, items) >= GOOD_TIMES;

function statusOf(s: JourneyState, id: string, items: string[], open: boolean): ProofStatus {
  const good = new Set(items.flatMap((i) => s.runs[i]?.good ?? []));
  const left = items.filter((i) => !s.runs[i]?.good.length);
  const signed = s.signed[id];
  const proven = !!signed || (good.size >= GOOD_DAYS && left.length === 0);
  const learned = proven || enough(s.runs, items);
  const last = [...good, ...(signed ? [signed] : [])].sort().pop();
  const days = Math.max(good.size, signed ? GOOD_DAYS : 1);
  return {
    state: proven ? 'proven' : learned ? 'learned' : open ? 'learning' : 'waiting',
    times: timesIn(s.runs, items),
    days: good.size,
    left,
    ...(learned && last ? { due: addDays(last, BACK_AFTER[Math.min(days, BACK_AFTER.length) - 1]) } : {}),
    ...(signed ? { signed } : {}),
  };
}

const isDone = (s: JourneyState, lesson: string) => (s.lessons[lesson]?.stars ?? 0) > 0;

export function proofStatus(s: JourneyState, p: Proof): ProofStatus {
  return statusOf(s, p.id, p.items, isDone(s, p.after));
}

export function pieceStatus(s: JourneyState, id: string, unit: UnitPath): ProofStatus {
  return statusOf(s, id, [id], isDone(s, unit.piecesAfter));
}

/** A piece the player's teacher set, open from the start. */
export const setStatus = (s: JourneyState, id: string): ProofStatus => statusOf(s, id, [id], true);

/** The day something was proven: by its third good day once every item has one, or by the teacher. */
export function provenOn(s: JourneyState, id: string, items: string[]): string | undefined {
  if (s.signed[id]) return s.signed[id];
  const firsts = items.flatMap((i) => s.runs[i]?.good.slice(0, 1) ?? []);
  const days = [...new Set(items.flatMap((i) => s.runs[i]?.good ?? []))].sort();
  if (days.length < GOOD_DAYS || firsts.length < items.length) return undefined;
  return [days[GOOD_DAYS - 1], ...firsts].sort().pop();
}

/** The day something was learned; for progress from before that was kept, the day it was proven. */
export const learnedOn = (s: JourneyState, id: string, items: string[]): string | undefined => s.learned?.[id] ?? provenOn(s, id, items);

/** Everything the path asks to be proven, unit by unit: its proofs, then its pieces. */
export const ASKED = PATH.flatMap((u) => [
  ...u.proofs.map((p) => ({ unit: u, id: p.id, title: p.title, items: p.items })),
  ...u.pieces.map((id) => ({ unit: u, id, title: activityById(id)!.title, items: [id] })),
]);

/** The same, and the pieces the teacher set, which belong to no unit. */
export const askedOf = (s: JourneyState): { unit?: UnitPath; id: string; title: string; items: string[] }[] => [
  ...ASKED,
  ...(s.teacher?.pieces ?? []).map(({ id, title }) => ({ id, title, items: [id] })),
];

export type UnitState = 'locked' | 'open' | 'ready' | 'passed';

export interface UnitStatus {
  state: UnitState;
  lessons: number;
  /** Proofs and pieces learned, of those it asks for. */
  learned: number;
  asked: number;
}

export function unitStatus(s: JourneyState, u: UnitPath): UnitStatus {
  const i = PATH.indexOf(u);
  const lessons = u.unit.lessons.filter((l) => isDone(s, l.id)).length;
  const pieces = Math.min(u.learn, u.pieces.filter((id) => isLearned(pieceStatus(s, id, u))).length);
  const learned = u.proofs.filter((p) => isLearned(proofStatus(s, p))).length + pieces;
  const asked = u.proofs.length + u.learn;
  const open = i === 0 || !!s.checks[PATH[i - 1].unit.id]?.passed;
  const state = s.checks[u.unit.id]?.passed ? 'passed' : !open ? 'locked' : lessons === u.unit.lessons.length && learned === asked ? 'ready' : 'open';
  return { state, lessons, learned, asked };
}

/** The unit being worked on: the first not passed, or undefined once the path is done. */
export function currentUnit(s: JourneyState): UnitPath | undefined {
  return PATH.find((u) => !s.checks[u.unit.id]?.passed);
}

export interface LessonStatus {
  state: 'locked' | 'open' | 'done';
  /** What holds it back: its unit, the lesson before it, or a proof that needs one good run first. */
  needs?: { unit: UnitPath } | { lesson: Lesson } | { proof: Proof };
}

export function lessonStatus(s: JourneyState, lesson: Lesson): LessonStatus {
  if (isDone(s, lesson.id)) return { state: 'done' };
  const u = PATH.find((x) => x.unit.lessons.includes(lesson))!;
  if (unitStatus(s, u).state === 'locked') return { state: 'locked', needs: { unit: PATH[PATH.indexOf(u) - 1] } };
  const at = u.unit.lessons.indexOf(lesson);
  const before = u.unit.lessons.slice(0, at);
  if (before.some((l) => !isDone(s, l.id))) return { state: 'locked', needs: { lesson: before[at - 1] } };
  const proof = u.proofs.find((p) => before.some((l) => l.id === p.after) && !s.signed[p.id] && !p.items.some((i) => s.runs[i]?.good.length));
  return proof ? { state: 'locked', needs: { proof } } : { state: 'open' };
}

/** The next lesson of the current unit, open or not. */
export function nextLesson(s: JourneyState): Lesson | undefined {
  return currentUnit(s)?.unit.lessons.find((l) => !isDone(s, l.id));
}

// On video --------------------------------------------------------------------------------

/** The views the lessons done so far have shown the player what to look for in. */
export function viewsTaught(s: JourneyState): View[] {
  return [...(isDone(s, 'find-c') ? (['body'] as const) : []), ...(isDone(s, 'fingers') ? (['right', 'left'] as const) : [])];
}

/** The last film of a view, if there is one. */
export const lastLook = (looks: Look[], view: View): Look | undefined => looks.findLast((l) => l.view === view && !l.skipped);

/** Days on which everything in a view came out right, or none once it no longer does. */
export function rightOnFilm(looks: Look[], view: View): number {
  if (lastLook(looks, view)?.fix.length) return 0;
  return new Set(looks.filter((l) => l.view === view && !l.skipped && !l.fix.length).map((l) => l.on)).size;
}

/** Days from one film to the next: until every view has come out right on enough days, and after. */
const FILM_EVERY = { learning: 3, settled: 7 };
/** A view with something to change comes round as if it were filmed this many days before. */
const FIX_FIRST = 6;

/** What to film today, if anything: a view never filmed, or the one whose turn it is. */
export function toFilm(s: JourneyState, today: string): View | null {
  const views = viewsTaught(s);
  const last = s.looks.at(-1);
  const settled = views.every((v) => rightOnFilm(s.looks, v) >= GOOD_DAYS);
  if (!views.length || (last && daysBetween(last.on, today) < FILM_EVERY[settled ? 'settled' : 'learning'])) return null;
  const waited = (v: View) => {
    const look = lastLook(s.looks, v);
    return look ? daysBetween(look.on, today) + (look.fix.length ? FIX_FIRST : 0) : Infinity;
  };
  return views.reduce((a, b) => (waited(b) > waited(a) ? b : a));
}

/** Skills for a teacher to judge that films can speak for, and the views that do. */
export const FILMED: Record<string, View[]> = { 'tech.posture': ['body'], 'tech.hand-shape': ['right', 'left'] };

export type SkillState = 'ahead' | 'learning' | 'learned' | 'proven' | 'teacher' | 'filmed';

/**
 * Where a skill stands. One the path proves is learned and proven with a proof of it, one only
 * a teacher can judge once a teacher marks it secure or signs off a proof of it, and any other
 * with its lesson. 'filmed' is a teacher's skill that has come out right on video and waits
 * for the teacher.
 */
export function skillState(s: JourneyState, skill: { id: string; judge: string }, secure: (id: string) => boolean): SkillState {
  if (secure(skill.id)) return 'proven';
  const taught = PATH.some((u) => u.unit.lessons.some((l) => l.teaches.includes(skill.id) && isDone(s, l.id)));
  const proofs = PATH.flatMap((u) => u.proofs.filter((p) => p.skills.includes(skill.id)));
  const forTeacher = skill.judge === 'teacher';
  if (proofs.some((p) => (forTeacher ? s.signed[p.id] : proofStatus(s, p).state === 'proven'))) return 'proven';
  if (!taught) return 'ahead';
  if (forTeacher) return FILMED[skill.id]?.every((v) => rightOnFilm(s.looks, v) >= GOOD_DAYS) ? 'filmed' : 'teacher';
  if (!proofs.length) return 'proven';
  return proofs.some((p) => proofStatus(s, p).state === 'learned') ? 'learned' : 'learning';
}

// Tests -----------------------------------------------------------------------------------

/** Marks of a test, as ABRSM marks a grade: 100 passes and 130 is a distinction, of 150. */
export const MARKS = { total: 150, pass: 100, merit: 120, distinction: 130 };
const WEIGHT: Record<Part, number> = { piece: 90, technique: 21, reading: 21, ear: 18 };
const PARTS: Part[] = ['piece', 'technique', 'reading', 'ear'];

export interface CheckItem {
  activity: string;
  part: Part;
  /** The most marks it can earn. */
  max: number;
}

/** Whether a unit ends its stage: its test then covers the whole stage. */
export function endsStage(u: UnitPath): boolean {
  return PATH[PATH.indexOf(u) + 1]?.unit.stage !== u.unit.stage;
}

/** What a unit's test asks, drawn by the seed, weighted as ABRSM weights its parts. */
export function testOf(s: JourneyState, u: UnitPath, seed: number): CheckItem[] {
  const whole = endsStage(u);
  const units = whole ? PATH.filter((x) => x.unit.stage === u.unit.stage) : [u];
  let state = (seed % 2147483646) + 1;
  const rand = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const draw = (list: string[], n: number) => {
    const left = [...new Set(list)];
    const out: string[] = [];
    while (out.length < n && left.length) out.push(...left.splice(Math.floor(rand() * left.length), 1));
    return out;
  };
  const items = units.flatMap((x) => x.proofs.flatMap((p) => p.items));
  const of = (part: Part) => items.filter((id) => partOf(activityById(id)!) === part);
  const pieces = units.flatMap((x) => x.pieces);
  const learned = pieces.filter((id) => s.signed[id] || enough(s.runs, [id]));
  const from = learned.length ? learned : pieces.length ? pieces.slice(0, 3) : of('piece');
  const chosen: Record<Part, string[]> = {
    piece: draw(from, whole ? 3 : 1),
    technique: draw(of('technique'), whole ? 3 : 2),
    reading: draw(of('reading'), whole ? 2 : 1),
    ear: draw(of('ear'), 2),
  };
  const present = PARTS.filter((p) => chosen[p].length);
  const totals = share(MARKS.total, present.map((p) => WEIGHT[p]));
  return present.flatMap((part, k) => {
    const most = share(totals[k], chosen[part].map(() => 1));
    return chosen[part].map((activity, i) => ({ activity, part, max: most[i] }));
  });
}

/** Splits whole marks by weight: the largest remainders take what rounding down leaves over. */
function share(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map(Math.floor);
  const order = exact.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0, over = total - out.reduce((a, b) => a + b, 0); k < over; k++) out[order[k][1]]++;
  return out;
}

/** Marks for one item from its score. */
export const marksFor = (item: CheckItem, score: number) => Math.round(item.max * score);

/** The share of its marks a part of a test must have, or it has to be played right before the next go. A bit over what the test needs. */
const FIRM = { ready: 0.8, early: 0.9 };

/** A unit's record after a test, with the marks of each part. Passing opens the next unit, but a test taken before everything is learned needs a distinction. */
export function sitTest(s: JourneyState, u: UnitPath, items: CheckItem[], marks: number[], on: string): Check {
  const old = s.checks[u.unit.id];
  const ready = unitStatus(s, u).state === 'ready';
  const total = marks.reduce((a, b) => a + b, 0);
  const passed = old?.passed ?? (total >= (ready ? MARKS.pass : MARKS.distinction) ? on : undefined);
  const left = items.filter((item, i) => marks[i] < (ready ? FIRM.ready : FIRM.early) * item.max).map((item) => item.activity);
  return { on, marks: total, best: Math.max(old?.best ?? 0, total), ...(passed ? { passed } : { left }) };
}

/** What a unit's test, sat and not passed, showed to need practice: it opens again once each of these has been right. */
export function toMend(s: JourneyState, u: UnitPath): string[] {
  const check = s.checks[u.unit.id];
  return check?.passed ? [] : (check?.left ?? []);
}

export function gradeOf(marks: number): 'Distinction' | 'Merit' | 'Pass' | null {
  return marks >= MARKS.distinction ? 'Distinction' : marks >= MARKS.merit ? 'Merit' : marks >= MARKS.pass ? 'Pass' : null;
}

// Today -----------------------------------------------------------------------------------

export type Block = { id: string; minutes: number; done?: boolean; /** Put off to another day, so done with. */ skipped?: boolean; /** The set of the day it is in, from the second on. */ set?: number } & (
  | { kind: 'lesson'; lesson: string }
  /** Activities to play for real. `review` ones are learned and come back to be kept. */
  | { kind: 'prove'; title: string; items: string[]; review?: boolean }
  | { kind: 'piece'; piece: string }
  | { kind: 'test'; unit: string }
  | { kind: 'video'; view: View }
);

const MINUTES: Record<Activity['kind'], number> = { play: 1.5, keys: 1.5, notes: 1.5, tap: 2, ear: 2, playback: 2.5, sight: 2.5 };
const ORDER: Record<Part, number> = { technique: 0, reading: 1, piece: 2, ear: 3 };

export interface PlanInput {
  today: string;
  /** Minutes to fill. */
  minutes: number;
  /** Whether video checks are part of practice. */
  film?: boolean;
  /** Which set of the day this is, from 1. */
  set?: number;
}

/**
 * A set of practice: a warm-up, what the teacher set, what is new, a piece, then reading, ear
 * and something to keep, as much as the time allows. What isn't learned yet comes in every set,
 * so there is always something else between one good run of it and the next.
 */
export function planDay(s: JourneyState, { today, minutes, film = true, set = 1 }: PlanInput): Block[] {
  const u = currentUnit(s);
  const just = s.visit?.on === today ? s.visit.id : undefined;
  const wanted: Block[] = [];
  const add = (b: Block | null) => {
    if (b && !wanted.some((w) => w.id === b.id)) wanted.push(b);
  };
  /** Up to `n` activities to play for real: those not right yet first, then those right least often, then longest ago. What was just played comes last. */
  const prove = (id: string, title: string, items: string[], n: number, review = false): Block => {
    const order = (i: string) => [i === just ? 1 : 0, s.runs[i]?.good.length ? 1 : 0, timesOf(s.runs[i])];
    const chosen = [...items]
      .sort((a, b) => {
        const [x, y] = [order(a), order(b)];
        const k = x.findIndex((v, j) => v !== y[j]);
        return k < 0 ? (s.runs[a]?.last.on ?? '').localeCompare(s.runs[b]?.last.on ?? '') : x[k] - y[k];
      })
      .slice(0, n);
    return { id, kind: 'prove', title, items: chosen, minutes: chosen.reduce((sum, i) => sum + MINUTES[activityById(i)!.kind], 0), ...(review ? { review } : {}) };
  };
  const homework = (s.teacher?.pieces ?? []).map(({ id, title }) => ({ id, title, items: [id], status: setStatus(s, id) }));
  const kept = [
    ...homework,
    ...PATH.flatMap((x) => [
      ...x.proofs.map((p) => ({ id: p.id, title: p.title, items: p.items, status: proofStatus(s, p) })),
      ...x.pieces.map((id) => ({ id, title: activityById(id)!.title, items: [id], status: pieceStatus(s, id, x) })),
    ]),
  ]
    .filter((r) => isLearned(r.status))
    .sort((a, b) => a.status.due!.localeCompare(b.status.due!));
  const reviews = kept.filter((r) => r.status.due! <= today);
  const review = (r: (typeof kept)[number], n: number) => prove(`review-${r.id}`, r.title, r.items, n, true);
  const toLearn = (id: string): Block => ({ id: `piece-${id}`, kind: 'piece', piece: id, minutes: s.runs[id] ? 3 : 8 });
  // One of the teacher's pieces comes in every set, each in its turn, and the others where there is time. The day's rounds of it take longest.
  const toDo = homework.filter((h) => !isLearned(h.status)).map((h) => ({ ...toLearn(h.id), ...(allRight(s.rounds?.[h.id], today) ? {} : { minutes: 8 }) }));
  const turn = toDo.length && (daysBetween('2026-01-01', today) + set) % toDo.length;
  const setPieces = [...toDo.slice(turn), ...toDo.slice(0, turn)];

  // First, while the device is still in the player's hand: it goes elsewhere for the film. What the film shows can then be put right in the rest.
  const view = film && toFilm(s, today);
  if (view) add({ id: 'video', kind: 'video', view, minutes: 2 });

  if (u) {
    const learning = u.proofs
      .map((p) => ({ p, status: proofStatus(s, p), part: partOf(activityById(p.items[0])!) }))
      .filter(({ status }) => status.state === 'learning')
      // Those right least often first, so that nothing lags behind.
      .sort((a, b) => a.status.times - b.status.times)
      .sort((a, b) => ORDER[a.part] - ORDER[b.part]);
    const lesson = nextLesson(s);
    const pieces = u.pieces.map((id) => ({ id, status: pieceStatus(s, id, u) }));
    const [piece] = pieces.filter((x) => x.status.state === 'learning').sort((a, b) => b.status.times - a.status.times);
    const mend = toMend(s, u);

    if (mend.length) add(prove(`mend-${u.unit.id}`, 'What the test showed', mend, mend.length));
    const warm = learning.find((x) => x.part === 'technique') ?? learning.find((x) => x.part === 'reading');
    if (warm) add(prove(`prove-${warm.p.id}`, warm.p.title, warm.p.items, 3));
    else if (reviews.length) add(review(reviews[0], 2));
    add(setPieces[0] ?? null);
    if (unitStatus(s, u).state === 'ready' && !mend.length) add({ id: `test-${u.unit.id}`, kind: 'test', unit: u.unit.id, minutes: endsStage(u) ? 12 : 8 });
    if (lesson && lessonStatus(s, lesson).state === 'open') add({ id: `lesson-${lesson.id}`, kind: 'lesson', lesson: lesson.id, minutes: 8 });
    setPieces.forEach(add);
    if (piece && pieces.filter((x) => isLearned(x.status)).length < u.learn) add(toLearn(piece.id));
    for (const { p } of learning) add(prove(`prove-${p.id}`, p.title, p.items, 2));
  }
  setPieces.forEach(add);
  for (const r of reviews) add(review(r, 1));

  // What the time allows, in the order above; what must come (a test, a lesson, a piece) always fits.
  const out: Block[] = [];
  let left = minutes;
  for (const b of wanted) {
    const must = out.length < 2 || b.kind === 'lesson' || b.kind === 'test' || b.kind === 'video' || (b.kind === 'piece' && b === (setPieces[0] ?? b));
    if (!must && b.minutes > left) continue;
    out.push(b);
    left -= b.minutes;
  }
  // A good run straight after the last one wouldn't count, so a set never starts with what was just played.
  const starts = (b: Block) => (b.kind === 'prove' ? b.items[0] : b.kind === 'piece' ? b.piece : b.id);
  const at = out.findIndex((b) => starts(b) !== just);
  if (at > 0) out.unshift(...out.splice(at, 1));
  const other = at < 0 && out.length ? kept.find((r) => r.items.some((i) => i !== just)) : undefined;
  if (other) out.unshift(review(other, 1));
  return set > 1 ? out.map((b) => ({ ...b, id: `${b.id}~${set}`, set })) : out;
}

/** A day's plan, kept so that it stays put while the player works through it. */
export interface DayPlan {
  on: string;
  blocks: Block[];
}

const has = (b: Block, id: string) => (b.kind === 'piece' ? b.piece === id : b.kind === 'prove' && b.items.includes(id));

/** The plan with a piece the teacher just set as what comes next. */
export function withPiece(plan: DayPlan, id: string): DayPlan {
  const blocks = plan.blocks.filter((b) => b.done || !has(b, id));
  const next = blocks.findIndex((b) => !b.done);
  const set = blocks.at(-1)?.set;
  // Numbered, as a piece can be set again the same day.
  const block: Block = { id: `piece-${id}~t${blocks.length}`, kind: 'piece', piece: id, minutes: 8, ...(set ? { set } : {}) };
  blocks.splice(next < 0 ? blocks.length : next, 0, block);
  return { ...plan, blocks };
}

/** The plan without a piece that is no longer there. */
export const withoutPiece = (plan: DayPlan, id: string): DayPlan => ({ ...plan, blocks: plan.blocks.filter((b) => !has(b, id)) });

/** Minutes short of the day's goal that are too few for another set. */
const SPARE = 2;

/** The plan to show now: the day's own, a new one for a new day, or with another set once all of it is done and the goal isn't reached. */
export function keepPlan(plan: DayPlan | null, s: JourneyState, input: Omit<PlanInput, 'set'>, practised = 0): DayPlan {
  if (!plan || plan.on !== input.today) return { on: input.today, blocks: planDay(s, input) };
  const left = input.minutes - practised;
  return left <= SPARE || plan.blocks.some((b) => !b.done) ? plan : withMore(plan, s, { ...input, minutes: left });
}

/** The plan with another set at its end, if there is anything to practise. */
export function withMore(plan: DayPlan, s: JourneyState, input: Omit<PlanInput, 'set'>): DayPlan {
  const more = planDay(s, { ...input, set: (plan.blocks.at(-1)?.set ?? 1) + 1 });
  return more.length ? { ...plan, blocks: [...plan.blocks, ...more] } : plan;
}
