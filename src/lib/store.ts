// Settings and progress, kept in localStorage when the page is allowed to use it.
import { useSyncExternalStore } from 'react';
import { addRun, type Check, type DayPlan, type Evidence, type Run } from './journey';
import type { HandChoice, RunResult, SessionConfig } from './practice/session';

export type LabelStyle = 'none' | 'letters' | 'solfege';
export type ViewChoice = 'both' | 'notes' | 'sheet' | 'page';

export interface Settings {
  labels: LabelStyle;
  fingers: boolean;
  /** Light up the keys to play next. */
  lightKeys: boolean;
  /** In the sheet-and-notes view, the falling notes fade as the player earns stars on a piece. */
  fadeNotes: boolean;
  keyHints: boolean;
  volume: number;
  reverb: boolean;
  metronome: boolean;
  metronomeVolume: number;
  /** Play the app's piano sound for MIDI input (off when the instrument makes its own). */
  midiSound: boolean;
  micSensitivity: number;
  latencyMs: number;
  view: ViewChoice;
  /** Minutes a day. */
  dailyGoal: number;
  /** Home offers to install Keyfall as an app until the player says not now. */
  installCard: boolean;
}

export interface SongProgress {
  stars: number;
  best: number;
  plays: number;
  last: string;
  /** Best stars by hand choice. */
  hands: Partial<Record<HandChoice, number>>;
}

export interface LessonProgress {
  stars: number;
  at: string;
}

/** The practice setup a library song keeps between visits. */
export type PracticeSetup = Pick<SessionConfig, 'mode' | 'hands' | 'tempo' | 'loop' | 'accompany' | 'countIn'>;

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
  /** Notes from the lesson going on now. */
  notes: string;
  /** Earlier lessons, oldest first. */
  lessons: TeacherLesson[];
  /** The teacher's marks by skill id, with the date of each. */
  marks: Record<string, { level: MarkLevel; on: string }>;
}

export interface Progress {
  songs: Record<string, SongProgress>;
  lessons: Record<string, LessonProgress>;
  /** Seconds practised per local date (YYYY-MM-DD). */
  days: Record<string, number>;
  trainer: { best: number; answered: number; correct: number };
  lastSong?: string;
  setups: Record<string, PracticeSetup>;
  teacher: Teacher;
  /** The one thing to change next time, noted after listening back, by piece id. */
  focus: Record<string, string>;
  /** What practice has shown of each activity (content/activities.ts), by its id. */
  runs: Record<string, Evidence>;
  /** Proofs and pieces the teacher has signed off, with the day. */
  signed: Record<string, string>;
  /** Each unit's test. */
  checks: Record<string, Check>;
  /** Today's practice. */
  plan: DayPlan | null;
}

interface State {
  settings: Settings;
  progress: Progress;
}

export const DEFAULT_SETTINGS: Settings = {
  labels: 'letters',
  fingers: true,
  lightKeys: true,
  fadeNotes: true,
  keyHints: true,
  volume: 0.8,
  reverb: true,
  metronome: false,
  metronomeVolume: 0.6,
  midiSound: true,
  micSensitivity: 0.5,
  latencyMs: 0,
  view: 'both',
  dailyGoal: 20,
  installCard: true,
};

export const EMPTY_PROGRESS: Progress = {
  songs: {},
  lessons: {},
  days: {},
  trainer: { best: 0, answered: 0, correct: 0 },
  setups: {},
  teacher: { next: '', tasks: [], notes: '', lessons: [], marks: {} },
  focus: {},
  runs: {},
  signed: {},
  checks: {},
  plan: null,
};

const KEY = 'keyfall:v1';

interface Saved {
  settings?: Partial<Settings>;
  progress?: Partial<Progress>;
}

/** Saved state over the defaults, so fields added since it was saved get theirs. */
function fromSaved(data: Saved): State {
  const teacher = { ...EMPTY_PROGRESS.teacher, ...data.progress?.teacher };
  return {
    settings: { ...DEFAULT_SETTINGS, ...data.settings },
    progress: {
      ...EMPTY_PROGRESS,
      ...data.progress,
      trainer: { ...EMPTY_PROGRESS.trainer, ...data.progress?.trainer },
      teacher: {
        ...teacher,
        tasks: Array.isArray(teacher.tasks) ? teacher.tasks : [],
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
const listeners = new Set<() => void>();

function commit(next: State) {
  state = next;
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
  const records = ['songs', 'lessons', 'days', 'setups', 'trainer', 'teacher', 'runs', 'signed', 'checks'];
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

export function recordSong(id: string, r: RunResult) {
  store.updateProgress((p) => {
    const old = p.songs[id];
    const complete = r.complete;
    const stars = complete ? r.stars : 0;
    const song: SongProgress = {
      stars: Math.max(old?.stars ?? 0, stars),
      best: Math.max(old?.best ?? 0, complete ? r.accuracy : 0),
      plays: (old?.plays ?? 0) + 1,
      last: new Date().toISOString(),
      hands: { ...old?.hands, [r.hands]: Math.max(old?.hands[r.hands] ?? 0, stars) },
    };
    return { ...p, songs: { ...p.songs, [id]: song }, lastSong: id };
  });
}

export function recordLesson(id: string, stars: number) {
  store.updateProgress((p) => {
    const old = p.lessons[id];
    return { ...p, lessons: { ...p.lessons, [id]: { stars: Math.max(old?.stars ?? 0, stars), at: new Date().toISOString() } } };
  });
}

/** Adds a run to what practice has shown of an activity. */
export function recordRun(id: string, run: Run, on = dayKey()) {
  store.updateProgress((p) => ({ ...p, runs: { ...p.runs, [id]: addRun(p.runs[id], run, on) } }));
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

export function saveCheck(unit: string, check: Check) {
  store.updateProgress((p) => ({ ...p, checks: { ...p.checks, [unit]: check } }));
}

export function savePlan(plan: DayPlan) {
  store.updateProgress((p) => (p.plan === plan ? p : { ...p, plan }));
}

/** Ticks a block of today's plan off. */
export function finishBlock(id: string) {
  store.updateProgress((p) => (p.plan ? { ...p, plan: { ...p.plan, blocks: p.plan.blocks.map((b) => (b.id === id ? { ...b, done: true } : b)) } } : p));
}

export function saveSetup(id: string, setup: PracticeSetup) {
  store.updateProgress((p) => ({ ...p, setups: { ...p.setups, [id]: setup } }));
}

export function setFocus(id: string, text: string) {
  store.updateProgress((p) => {
    const focus = { ...p.focus };
    if (text) focus[id] = text;
    else delete focus[id];
    return { ...p, focus };
  });
}

export function updateTeacher(fn: (t: Teacher) => Teacher) {
  store.updateProgress((p) => ({ ...p, teacher: fn(p.teacher) }));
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

export function recordTrainer(answered: number, correct: number, streak: number) {
  store.updateProgress((p) => ({
    ...p,
    trainer: {
      best: Math.max(p.trainer.best, streak),
      answered: p.trainer.answered + answered,
      correct: p.trainer.correct + correct,
    },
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
