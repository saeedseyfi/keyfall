// The rules of the path (content/path.ts): what counts as a good run, when something is
// proven, when lessons and units open, what a test asks and how it is marked, and what to
// practise today. Pure: dates come in as YYYY-MM-DD, so tests can walk through weeks.
import { activityById, partOf, type Activity, type Part } from '../content/activities';
import type { Lesson } from '../content/course';
import { PATH, type Proof, type UnitPath } from '../content/path';
import type { TouchResult } from './practice/touch';
import type { Rhythm } from './takes/rhythm';
import type { Look, View } from './video/views';

/** Something is proven by good runs on this many different days. */
export const GOOD_DAYS = 3;
/** Days until something proven comes back for review, longer each time it is still there. */
const REVIEW_AFTER = [7, 14, 30, 60];

/** What practice has shown of one activity. */
export interface Evidence {
  /** Days with a good run, oldest first. */
  good: string[];
  /** The last run: its day, its score from 0 to 1, and whether it was good. */
  last: { on: string; score: number; good: boolean };
  tries: number;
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
}

/** Good days kept of an activity: the first, which proved it, and the latest. */
const KEEP_DAYS = 12;

export function addRun(old: Evidence | undefined, run: Run, on: string): Evidence {
  const good = old?.good ?? [];
  const more = run.good && !good.includes(on) ? [...good, on] : good;
  return {
    good: more.length > KEEP_DAYS ? [...more.slice(0, GOOD_DAYS), ...more.slice(GOOD_DAYS - KEEP_DAYS)] : more,
    last: { on, score: run.score, good: run.good },
    tries: (old?.tries ?? 0) + 1,
  };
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
  state: 'waiting' | 'learning' | 'proven';
  /** Different days with a good run. */
  days: number;
  /** Activities without a good run yet. */
  left: string[];
  /** A proven one: the day it comes back. */
  due?: string;
  signed?: string;
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

function statusOf(s: JourneyState, id: string, items: string[], open: boolean): ProofStatus {
  const good = new Set(items.flatMap((i) => s.runs[i]?.good ?? []));
  const left = items.filter((i) => !s.runs[i]?.good.length);
  const signed = s.signed[id];
  const proven = !!signed || (good.size >= GOOD_DAYS && left.length === 0);
  const last = [...good, ...(signed ? [signed] : [])].sort().pop();
  const over = Math.max(0, good.size - GOOD_DAYS);
  return {
    state: proven ? 'proven' : open ? 'learning' : 'waiting',
    days: good.size,
    left,
    ...(proven && last ? { due: addDays(last, REVIEW_AFTER[Math.min(over, REVIEW_AFTER.length - 1)]) } : {}),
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

/** The day something was proven: by its third good day once every item has one, or by the teacher. */
export function provenOn(s: JourneyState, id: string, items: string[]): string | undefined {
  if (s.signed[id]) return s.signed[id];
  const firsts = items.flatMap((i) => s.runs[i]?.good.slice(0, 1) ?? []);
  const days = [...new Set(items.flatMap((i) => s.runs[i]?.good ?? []))].sort();
  if (days.length < GOOD_DAYS || firsts.length < items.length) return undefined;
  return [days[GOOD_DAYS - 1], ...firsts].sort().pop();
}

/** Everything the path asks to be proven, unit by unit: its proofs, then its pieces. */
export const ASKED = PATH.flatMap((u) => [
  ...u.proofs.map((p) => ({ unit: u, id: p.id, title: p.title, items: p.items })),
  ...u.pieces.map((id) => ({ unit: u, id, title: activityById(id)!.title, items: [id] })),
]);

export type UnitState = 'locked' | 'open' | 'ready' | 'passed';

export interface UnitStatus {
  state: UnitState;
  lessons: number;
  /** Proofs proven and pieces learned, of those it asks for. */
  proven: number;
  asked: number;
}

export function unitStatus(s: JourneyState, u: UnitPath): UnitStatus {
  const i = PATH.indexOf(u);
  const lessons = u.unit.lessons.filter((l) => isDone(s, l.id)).length;
  const pieces = Math.min(u.learn, u.pieces.filter((id) => pieceStatus(s, id, u).state === 'proven').length);
  const proven = u.proofs.filter((p) => proofStatus(s, p).state === 'proven').length + pieces;
  const asked = u.proofs.length + u.learn;
  const open = i === 0 || !!s.checks[PATH[i - 1].unit.id]?.passed;
  const state = s.checks[u.unit.id]?.passed ? 'passed' : !open ? 'locked' : lessons === u.unit.lessons.length && proven === asked ? 'ready' : 'open';
  return { state, lessons, proven, asked };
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

export type SkillState = 'ahead' | 'learning' | 'proven' | 'teacher' | 'filmed';

/**
 * Where a skill stands. One the path proves counts once a proof of it is proven, one only a
 * teacher can judge once a teacher marks it secure or signs off a proof of it, and any other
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
  return proofs.length ? 'learning' : 'proven';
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
  const learned = pieces.filter((id) => s.signed[id] || (s.runs[id]?.good.length ?? 0) >= GOOD_DAYS);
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

/** A unit's record after a test. Passing opens the next unit, but a test taken before everything is proven needs a distinction. */
export function sitTest(s: JourneyState, u: UnitPath, marks: number, on: string): Check {
  const old = s.checks[u.unit.id];
  const { state } = unitStatus(s, u);
  const passed = old?.passed ?? (marks >= (state === 'ready' ? MARKS.pass : MARKS.distinction) ? on : undefined);
  return { on, marks, best: Math.max(old?.best ?? 0, marks), ...(passed ? { passed } : {}) };
}

/** Whether a unit's test was sat today and not passed: what it showed needs practice before the next go, on another day. */
export function satToday(s: JourneyState, u: UnitPath, today: string): boolean {
  const check = s.checks[u.unit.id];
  return check?.on === today && !check.passed;
}

export function gradeOf(marks: number): 'Distinction' | 'Merit' | 'Pass' | null {
  return marks >= MARKS.distinction ? 'Distinction' : marks >= MARKS.merit ? 'Merit' : marks >= MARKS.pass ? 'Pass' : null;
}

// Today -----------------------------------------------------------------------------------

export type Block = { id: string; minutes: number; done?: boolean; /** Put off to another day, so done with. */ skipped?: boolean } & (
  | { kind: 'lesson'; lesson: string }
  /** Activities to play for real. `review` ones are proven and come back to be kept. */
  | { kind: 'prove'; title: string; items: string[]; review?: boolean }
  | { kind: 'piece'; piece: string }
  | { kind: 'test'; unit: string }
  | { kind: 'video'; view: View }
);

const MINUTES: Record<Activity['kind'], number> = { play: 1.5, keys: 1.5, notes: 1.5, tap: 2, ear: 2, playback: 2.5, sight: 2.5 };
const ORDER: Record<Part, number> = { technique: 0, reading: 1, piece: 2, ear: 3 };

/** Up to `n` activities of a proof for today: those without a good run first, then those longest ago; none already good today. */
function itemsFor(s: JourneyState, items: string[], today: string, n: number): string[] {
  const last = (id: string) => s.runs[id]?.good.at(-1) ?? '';
  return items
    .filter((id) => last(id) !== today)
    .sort((a, b) => last(a).localeCompare(last(b)))
    .slice(0, n);
}

const proveBlock = (s: JourneyState, id: string, title: string, items: string[], today: string, n: number, review = false): Block | null => {
  const chosen = itemsFor(s, items, today, n);
  if (!chosen.length) return null;
  const minutes = chosen.reduce((sum, i) => sum + MINUTES[activityById(i)!.kind], 0);
  return { id: `${review ? 'review' : 'prove'}-${id}`, kind: 'prove', title, items: chosen, minutes, ...(review ? { review } : {}) };
};

export interface PlanInput {
  today: string;
  minutes: number;
  /** Whether video checks are part of practice. */
  film?: boolean;
  /** Blocks done today already: they aren't offered again. */
  done?: string[];
}

/** Today's practice: a warm-up, what is new, a piece, then reading, ear and something to keep, as much as the time allows. */
export function planDay(s: JourneyState, { today, minutes, film = true, done = [] }: PlanInput): Block[] {
  const u = currentUnit(s);
  const wanted: Block[] = [];
  const add = (b: Block | null) => {
    if (b && !done.includes(b.id) && !wanted.some((w) => w.id === b.id)) wanted.push(b);
  };
  const reviews = PATH.flatMap((x) => [
    ...x.proofs.map((p) => ({ id: p.id, title: p.title, items: p.items, status: proofStatus(s, p) })),
    ...x.pieces.map((id) => ({ id, title: activityById(id)!.title, items: [id], status: pieceStatus(s, id, x) })),
  ])
    .filter((r) => r.status.state === 'proven' && r.status.due! <= today)
    .sort((a, b) => a.status.due!.localeCompare(b.status.due!));

  // Early on, so that what the film shows can be put right in the rest of the practice.
  const video = () => {
    const view = film && toFilm(s, today);
    if (view) add({ id: 'video', kind: 'video', view, minutes: 2 });
  };

  if (u) {
    const learning = u.proofs
      .map((p) => ({ p, status: proofStatus(s, p) }))
      .filter(({ status }) => status.state === 'learning')
      // The least proven first, so that nothing lags behind.
      .sort((a, b) => a.status.days - b.status.days);
    const parts = learning.map(({ p }) => ({ p, part: partOf(activityById(p.items[0])!) })).sort((a, b) => ORDER[a.part] - ORDER[b.part]);
    const lesson = nextLesson(s);
    const piece = u.pieces.map((id) => ({ id, status: pieceStatus(s, id, u) })).filter((x) => x.status.state === 'learning').sort((a, b) => b.status.days - a.status.days)[0];
    const pieces = u.pieces.filter((id) => pieceStatus(s, id, u).state === 'proven').length;

    const warm = parts.find((x) => x.part === 'technique') ?? parts.find((x) => x.part === 'reading');
    if (warm) add(proveBlock(s, warm.p.id, warm.p.title, warm.p.items, today, 3));
    else if (reviews.length) add(proveBlock(s, reviews[0].id, reviews[0].title, reviews[0].items, today, 2, true));
    video();
    if (unitStatus(s, u).state === 'ready' && !satToday(s, u, today)) add({ id: `test-${u.unit.id}`, kind: 'test', unit: u.unit.id, minutes: endsStage(u) ? 12 : 8 });
    if (lesson && lessonStatus(s, lesson).state === 'open') add({ id: `lesson-${lesson.id}`, kind: 'lesson', lesson: lesson.id, minutes: 8 });
    if (piece && pieces < u.learn) add({ id: `piece-${piece.id}`, kind: 'piece', piece: piece.id, minutes: 8 });
    for (const { p } of parts) add(proveBlock(s, p.id, p.title, p.items, today, 2));
  }
  video();
  for (const r of reviews) add(proveBlock(s, r.id, r.title, r.items, today, 1, true));

  // What the time allows, in the order above; what must come (a test, a lesson, the piece) always fits.
  const out: Block[] = [];
  let left = minutes;
  for (const b of wanted) {
    const must = out.length < 2 || b.kind === 'lesson' || b.kind === 'test' || b.kind === 'piece' || b.kind === 'video';
    if (!must && b.minutes > left) continue;
    out.push(b);
    left -= b.minutes;
  }
  return out;
}

/** A day's plan, kept so that it stays put while the player works through it. */
export interface DayPlan {
  on: string;
  blocks: Block[];
}

/** Time left, in minutes, too short to add anything for. */
const SPARE = 2;

/** The plan to show now: the day's own, a new one for a new day, or with more at its end once all of it is done and time is left. */
export function keepPlan(plan: DayPlan | null, s: JourneyState, input: Omit<PlanInput, 'done'>): DayPlan {
  if (!plan || plan.on !== input.today) return { on: input.today, blocks: planDay(s, input) };
  if (plan.blocks.some((b) => !b.done)) return plan;
  const left = input.minutes - plan.blocks.reduce((sum, b) => sum + b.minutes, 0);
  if (left <= SPARE) return plan;
  const more = planDay(s, { ...input, minutes: left, done: plan.blocks.map((b) => b.id) });
  return more.length ? { ...plan, blocks: [...plan.blocks, ...more] } : plan;
}
