// Settings and progress, kept in localStorage when the page is allowed to use it.
import { useSyncExternalStore } from 'react';
import { isPiece, setOwn } from '../content/own';
import { withPiece, withRun, withVisit, withoutPiece, type Block, type Check, type DayPlan, type Evidence, type Run, type Visit } from './journey';
import type { SongDef } from './music/score';
import type { Naming } from './music/theory';
import { withGo, type RoundLog } from './practice/rounds';
import type { Look } from './video/views';

export interface Settings {
  /** What notes are called, everywhere (names.ts). */
  names: Naming;
  /** Names on the keys and the falling notes. */
  labels: boolean;
  fingers: boolean;
  volume: number;
  reverb: boolean;
  /** The metronome clicks while practising in time. */
  clicks: boolean;
  metronomeVolume: number;
  /** Play the app's piano sound for MIDI input (off when the instrument makes its own). */
  midiSound: boolean;
  micSensitivity: number;
  /** Keys that need a lower bar to be heard on this piano, in steps, by MIDI number. */
  keyEase: Record<string, number>;
  /** The player has let the microphone listen, so it starts by itself when it's needed. */
  listen: boolean;
  /** The sound check has been done, or skipped. */
  soundChecked: boolean;
  /** How late the player's notes come in: the time sound takes out of the speaker and back in through the microphone. */
  latencyMs: number;
  /** Minutes a day. */
  dailyGoal: number;
  /** Screens go on by themselves after a moment, so the player's hands can stay on the piano. */
  goOn: boolean;
  /** A video check of the player's hands or posture is part of practice every few days. */
  film: boolean;
  /** Today offers to install Keyfall as an app until the player says not now. */
  installCard: boolean;
  /** Today asks for the piece a teacher set until there is one or the player says not now. */
  teacherCard: boolean;
}

export interface LessonProgress {
  stars: number;
  at: string;
}

/** How far a teacher has seen a skill come: still working on it, or secure. */
export type MarkLevel = 'working' | 'secure';

export interface TeacherTask {
  id: string;
  text: string;
  done: boolean;
}

/** A lesson with a teacher, filed when it ends. */
export interface TeacherLesson {
  /** Local date (YYYY-MM-DD). */
  on: string;
  notes: string;
  /** The tasks set for the weeks after it. */
  tasks: TeacherTask[];
}

export interface Teacher {
  /** Date of the next lesson (YYYY-MM-DD), or empty. */
  next: string;
  /** What to practise until the next lesson. */
  tasks: TeacherTask[];
  /** The music they set (content/own.ts), the latest last. */
  pieces: SongDef[];
  /** Notes from the lesson going on now. */
  notes: string;
  /** Earlier lessons, oldest first. */
  lessons: TeacherLesson[];
  /** The teacher's marks by skill id, with the date of each. */
  marks: Record<string, { level: MarkLevel; on: string }>;
}

export interface Progress {
  lessons: Record<string, LessonProgress>;
  /** Seconds practised per local date (YYYY-MM-DD). */
  days: Record<string, number>;
  teacher: Teacher;
  /** What practice has shown of each activity (content/activities.ts), by its id. */
  runs: Record<string, Evidence>;
  /** Proofs and pieces the teacher has signed off, with the day. */
  signed: Record<string, string>;
  /** Each unit's test. */
  checks: Record<string, Check>;
  /** Today's practice. */
  plan: DayPlan | null;
  /** The stage of learning (practice/coach.ts) each piece has come to, by its id. */
  stages: Record<string, number>;
  /** How the rounds of each of the teacher's pieces (practice/rounds.ts) went, by its id. */
  rounds: Record<string, RoundLog>;
  /** Video checks of the hands and posture, oldest first. */
  looks: Look[];
  /** What is being played: a good run counts again once something else was played. */
  visit: Visit | null;
  /** The day each proof and piece was learned. */
  learned: Record<string, string>;
}

interface State {
  settings: Settings;
  progress: Progress;
}

export const DEFAULT_SETTINGS: Settings = {
  names: 'letters',
  labels: true,
  fingers: true,
  volume: 0.8,
  reverb: true,
  clicks: true,
  metronomeVolume: 0.6,
  midiSound: true,
  micSensitivity: 0.5,
  keyEase: {},
  listen: false,
  soundChecked: false,
  latencyMs: 0,
  dailyGoal: 20,
  goOn: true,
  film: true,
  installCard: true,
  teacherCard: true,
};

export const EMPTY_PROGRESS: Progress = {
  lessons: {},
  days: {},
  teacher: { next: '', tasks: [], pieces: [], notes: '', lessons: [], marks: {} },
  runs: {},
  signed: {},
  checks: {},
  plan: null,
  stages: {},
  rounds: {},
  looks: [],
  visit: null,
  learned: {},
};

const KEY = 'keyfall:v1';

interface Saved {
  settings?: Partial<Settings>;
  progress?: Partial<Progress>;
}

/** Settings over the defaults. The names of the notes and whether they show were one setting once. */
function settingsFrom(saved: Partial<Settings> = {}): Settings {
  const labels: unknown = saved.labels;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    ...(typeof labels === 'string' && { names: labels === 'solfege' ? 'solfege' : 'letters', labels: labels !== 'none' }),
  };
}

/** Saved state over the defaults, so fields added since it was saved get theirs. */
function fromSaved(data: Saved): State {
  const teacher = { ...EMPTY_PROGRESS.teacher, ...data.progress?.teacher };
  return {
    settings: settingsFrom(data.settings),
    progress: {
      ...EMPTY_PROGRESS,
      ...data.progress,
      looks: Array.isArray(data.progress?.looks) ? data.progress.looks : [],
      teacher: {
        ...teacher,
        tasks: Array.isArray(teacher.tasks) ? teacher.tasks : [],
        pieces: Array.isArray(teacher.pieces) ? teacher.pieces.filter(isPiece) : [],
        lessons: Array.isArray(teacher.lessons) ? teacher.lessons : [],
      },
    },
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return fromSaved(JSON.parse(raw) as Saved);
  } catch {
    /* storage blocked or corrupt: start fresh */
  }
  return { settings: DEFAULT_SETTINGS, progress: EMPTY_PROGRESS };
}

let state = load();
setOwn(state.progress.teacher.pieces);
const listeners = new Set<() => void>();

function commit(next: State) {
  state = next;
  setOwn(state.progress.teacher.pieces);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* not persisted, still works for this visit */
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const store = {
  subscribe,
  get settings(): Settings {
    return state.settings;
  },
  get progress(): Progress {
    return state.progress;
  },
  setSettings(patch: Partial<Settings>) {
    commit({ ...state, settings: { ...state.settings, ...patch } });
  },
  updateProgress(fn: (p: Progress) => Progress) {
    commit({ ...state, progress: fn(state.progress) });
  },
  reset() {
    commit({ settings: DEFAULT_SETTINGS, progress: EMPTY_PROGRESS });
  },
};

// A copy in a file ---------------------------------------------------------------------

const FILE_TAG = 'keyfall';

/** Settings and progress as the text of a file, to keep or to move to another device. */
export function exportState(now = new Date()): string {
  return JSON.stringify({ app: FILE_TAG, version: 1, saved: now.toISOString(), settings: state.settings, progress: state.progress }, null, 2);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Replaces settings and progress with a copy from exportState. False, changing nothing, when the text isn't one. */
export function importState(text: string): boolean {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return false;
  }
  if (!isRecord(data) || data.app !== FILE_TAG || !isRecord(data.settings) || !isRecord(data.progress)) return false;
  const p = data.progress;
  const records = ['lessons', 'days', 'teacher', 'runs', 'signed', 'checks', 'stages', 'rounds', 'learned'];
  if (records.some((k) => k in p && !isRecord(p[k]))) return false;
  commit(fromSaved({ settings: data.settings as Partial<Settings>, progress: p as Partial<Progress> }));
  return true;
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => state.settings);
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, () => state.progress);
}

// Dates -------------------------------------------------------------------------------

export function dayKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** The last `n` local dates, oldest first. */
export function lastDays(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
    out.push(dayKey(x));
  }
  return out;
}

/** Streak freezes: how many a player starts with, the most they can hold, and the practice days that earn one more. */
export const FREEZES = { start: 2, max: 3, earnEvery: 7 };

export interface Streak {
  /** Days practised in the current streak. */
  days: number;
  /** Freezes left. */
  freezes: number;
  /** Missed days in the current streak that a freeze covered. */
  frozen: string[];
}

/**
 * Days in a row with at least a minute of practice, ending today (or yesterday, until
 * today is practised). A missed day spends a freeze instead of ending the streak.
 */
export function streakOf(p: Progress, now = new Date()): Streak {
  const practised = (key: string) => (p.days[key] ?? 0) >= 60;
  const today = dayKey(now);
  let days = 0;
  let freezes = FREEZES.start;
  let frozen: string[] = [];
  const count = () => {
    days++;
    if (days % FREEZES.earnEvery === 0) freezes = Math.min(FREEZES.max, freezes + 1);
  };
  const first = Object.keys(p.days).filter(practised).sort()[0];
  if (first) {
    for (const d = new Date(`${first}T12:00:00`); dayKey(d) < today; d.setDate(d.getDate() + 1)) {
      const key = dayKey(d);
      if (practised(key)) count();
      else if (days > 0 && freezes > 0) {
        freezes--;
        frozen.push(key);
      } else {
        days = 0;
        frozen = [];
      }
    }
  }
  if (practised(today)) count();
  return { days, freezes, frozen };
}

/** Lessons finished with at least a star: the ones that count as done. */
export function lessonsDone(p: Progress): Record<string, LessonProgress> {
  return Object.fromEntries(Object.entries(p.lessons).filter(([, l]) => l.stars > 0));
}

// Recording ---------------------------------------------------------------------------

export function recordLesson(id: string, stars: number, on = dayKey()) {
  store.updateProgress((before) => {
    const p = withVisit(before, `lesson-${id}`, on);
    const old = p.lessons[id];
    return { ...p, lessons: { ...p.lessons, [id]: { stars: Math.max(old?.stars ?? 0, stars), at: new Date().toISOString() } } };
  });
}

/** Adds a run to what practice has shown of an activity. */
export function recordRun(id: string, run: Run, on = dayKey()) {
  store.updateProgress((p) => withRun(p, id, run, on));
}

/** Records or takes back a teacher's word that a proof or piece is secure. */
export function signOff(id: string, signed: boolean, on = dayKey()) {
  store.updateProgress((p) => {
    const all = { ...p.signed };
    if (signed) all[id] = on;
    else delete all[id];
    return { ...p, signed: all };
  });
}

/** Keeps a unit's test as it was sat, and ticks it off today's plan if it was due. */
export function saveCheck(unit: string, check: Check) {
  store.updateProgress((p) => ({ ...p, checks: { ...p.checks, [unit]: check }, plan: ticked(p.plan, (b) => b.kind === 'test' && b.unit === unit) }));
}

export function savePlan(plan: DayPlan) {
  store.updateProgress((p) => (p.plan === plan ? p : { ...p, plan }));
}

export function saveStage(id: string, stage: number) {
  store.updateProgress((p) => ({ ...p, stages: { ...p.stages, [id]: stage } }));
}

/** Keeps a go at round `i` of a piece's `of`. */
export function saveRound(id: string, i: number, of: number, go: { good: boolean; cold: boolean }, on = dayKey()) {
  store.updateProgress((p) => ({ ...p, rounds: { ...p.rounds, [id]: withGo(p.rounds[id] ?? {}, on, i, of, go) } }));
}

/** Keeps what a film showed, and ticks it off today's plan if it was due. */
export function saveLook(look: Look) {
  store.updateProgress((p) => ({
    ...p,
    looks: [...p.looks, look].slice(-60),
    plan: ticked(p.plan, (b) => b.kind === 'video' && b.view === look.view, look.skipped),
  }));
}

const ticked = (plan: DayPlan | null, is: (b: Block) => boolean, skipped?: boolean) =>
  plan && { ...plan, blocks: plan.blocks.map((b) => (is(b) ? { ...b, done: true, ...(skipped ? { skipped } : {}) } : b)) };

/** Ticks a block of today's plan off. */
export function finishBlock(id: string) {
  store.updateProgress((p) => ({ ...p, plan: ticked(p.plan, (b) => b.id === id) }));
}

/** Ticks a piece off today's plan, where it was played from elsewhere. */
export function finishPiece(id: string) {
  store.updateProgress((p) => ({ ...p, plan: ticked(p.plan, (b) => b.kind === 'piece' && b.piece === id) }));
}

export function updateTeacher(fn: (t: Teacher) => Teacher) {
  store.updateProgress((p) => ({ ...p, teacher: fn(p.teacher) }));
}

/** Keeps a piece the teacher set, in place of one with its title, and puts it next in today's practice. */
export function addPiece(piece: SongDef) {
  store.updateProgress((p) => ({
    ...p,
    teacher: { ...p.teacher, pieces: [...p.teacher.pieces.filter((x) => x.id !== piece.id), piece] },
    plan: p.plan && withPiece(p.plan, piece.id),
  }));
}

/** Takes a piece out. What practice has shown of it stays, for when it is set again. */
export function removePiece(id: string) {
  store.updateProgress((p) => ({ ...p, teacher: { ...p.teacher, pieces: p.teacher.pieces.filter((x) => x.id !== id) }, plan: p.plan && withoutPiece(p.plan, id) }));
}

/** Sets or clears the teacher's mark on a skill. */
export function markSkill(id: string, level: MarkLevel | null, on = dayKey()) {
  updateTeacher((t) => {
    const marks = { ...t.marks };
    if (level) marks[id] = { level, on };
    else delete marks[id];
    return { ...t, marks };
  });
}

/** Files the lesson going on now with its notes and tasks; the tasks carry on, unticked, for the weeks after it. */
export function finishTeacherLesson(on = dayKey()) {
  updateTeacher((t) => ({
    ...t,
    lessons: [...t.lessons, { on, notes: t.notes.trim(), tasks: t.tasks }],
    notes: '',
    tasks: t.tasks.map((x) => ({ ...x, done: false })),
  }));
}

// Practice time -----------------------------------------------------------------------

let lastActivity = -Infinity;
let clockStarted = false;

/** Marks that the player is practising right now (a key press, a running song). */
export function markActivity() {
  lastActivity = performance.now();
}

/** Counts time in five-second steps while the page is visible and in use. */
export function startPracticeClock() {
  if (clockStarted) return;
  clockStarted = true;
  setInterval(() => {
    if (document.visibilityState !== 'visible' || performance.now() - lastActivity > 15000) return;
    const key = dayKey();
    store.updateProgress((p) => ({ ...p, days: { ...p.days, [key]: (p.days[key] ?? 0) + 5 } }));
  }, 5000);
}
