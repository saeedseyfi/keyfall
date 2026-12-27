import { describe, expect, it } from 'vitest';
import { ownById, readPiece } from '../content/own';
import {
  DEFAULT_SETTINGS,
  EMPTY_PROGRESS,
  FREEZES,
  addPiece,
  dayKey,
  exportState,
  finishBlock,
  finishPiece,
  finishTeacherLesson,
  importState,
  lessonsDone,
  markSkill,
  recordLesson,
  recordRun,
  removePiece,
  saveCheck,
  savePlan,
  saveRound,
  signOff,
  store,
  streakOf,
  updateTeacher,
  type Progress,
} from './store';

const NOW = new Date('2026-12-20T15:00:00');
const read = readPiece('Three notes\nR: C4q D4 E4h');
const PIECE = 'piece' in read ? read.piece : null!;

function dateBefore(days: number): string {
  const d = new Date(NOW);
  d.setDate(d.getDate() - days);
  return dayKey(d);
}

/** Progress with `seconds` of practice on each of the days that many days before NOW. */
function practised(daysAgo: number[], seconds = 300): Progress {
  const days: Record<string, number> = {};
  for (const n of daysAgo) days[dateBefore(n)] = seconds;
  return { ...EMPTY_PROGRESS, days };
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('streak', () => {
  it('counts days in a row, with today once it is practised', () => {
    expect(streakOf(practised([]), NOW)).toEqual({ days: 0, freezes: FREEZES.start, frozen: [] });
    expect(streakOf(practised([1, 2, 3]), NOW).days).toBe(3);
    expect(streakOf(practised([0, 1, 2, 3]), NOW).days).toBe(4);
  });

  it('needs a minute of practice for a day to count', () => {
    expect(streakOf(practised([0], 59), NOW).days).toBe(0);
    expect(streakOf(practised([0], 60), NOW).days).toBe(1);
  });

  it('spends a freeze on each missed day', () => {
    expect(streakOf(practised([0, 1, 3]), NOW)).toEqual({ days: 3, freezes: FREEZES.start - 1, frozen: [dateBefore(2)] });
    // Yesterday is over, so it spends a freeze before today is practised.
    expect(streakOf(practised([2, 3]), NOW)).toEqual({ days: 2, freezes: FREEZES.start - 1, frozen: [dateBefore(1)] });
  });

  it('ends when a missed day finds no freeze left', () => {
    expect(streakOf(practised([0, 4]), NOW)).toEqual({ days: 1, freezes: 0, frozen: [] });
  });

  it('earns a freeze every seven days, up to the most a player can hold', () => {
    expect(streakOf(practised(range(7)), NOW).freezes).toBe(FREEZES.start + 1);
    expect(streakOf(practised(range(30)), NOW).freezes).toBe(FREEZES.max);
  });
});

describe('lessons', () => {
  it('counts a lesson as done only with a star', () => {
    const p = practised([]);
    p.lessons = { a: { stars: 0, at: '' }, b: { stars: 2, at: '' } };
    expect(Object.keys(lessonsDone(p))).toEqual(['b']);
  });
});

describe('a copy in a file', () => {
  it('brings back the same settings and progress', () => {
    store.reset();
    store.setSettings({ dailyGoal: 30, clicks: false });
    store.updateProgress((p) => ({ ...p, days: { '2026-12-01': 600 } }));
    markSkill('tech.posture', 'working', '2026-12-01');
    const file = exportState();
    store.reset();
    expect(importState(file)).toBe(true);
    expect(store.settings.dailyGoal).toBe(30);
    expect(store.settings.clicks).toBe(false);
    expect(store.progress.days).toEqual({ '2026-12-01': 600 });
    expect(store.progress.teacher.marks['tech.posture']).toEqual({ level: 'working', on: '2026-12-01' });
  });

  it('fills in what an older copy lacks', () => {
    store.reset();
    const old = { app: 'keyfall', version: 1, settings: { dailyGoal: 15 }, progress: { days: { '2026-11-30': 120 } } };
    expect(importState(JSON.stringify(old))).toBe(true);
    expect(store.settings.dailyGoal).toBe(15);
    expect(store.settings.clicks).toBe(DEFAULT_SETTINGS.clicks);
    expect(store.progress.teacher).toEqual(EMPTY_PROGRESS.teacher);
    expect(store.progress.runs).toEqual({});
    expect(store.progress.plan).toBeNull();
  });

  it('keeps what an older version saved and this one has no use for', () => {
    store.reset();
    const old = { app: 'keyfall', settings: {}, progress: { songs: { twinkle: { stars: 3 } } } };
    expect(importState(JSON.stringify(old))).toBe(true);
    expect(JSON.parse(exportState()).progress.songs).toEqual({ twinkle: { stars: 3 } });
  });

  it('drops task lists that are not lists', () => {
    store.reset();
    const odd = { app: 'keyfall', settings: {}, progress: { teacher: { tasks: 'scales', lessons: 3, notes: 'Hi' } } };
    expect(importState(JSON.stringify(odd))).toBe(true);
    expect(store.progress.teacher.tasks).toEqual([]);
    expect(store.progress.teacher.lessons).toEqual([]);
    expect(store.progress.teacher.notes).toBe('Hi');
  });

  it('keeps the pieces a teacher set, and drops what can’t be played', () => {
    store.reset();
    addPiece(PIECE);
    const file = JSON.parse(exportState());
    file.progress.teacher.pieces.push({ title: 'Nothing' }, 'Scales', { ...PIECE, id: 'own-x', rh: 'X4' });
    store.reset();
    expect(ownById(PIECE.id)).toBeUndefined();
    expect(importState(JSON.stringify(file))).toBe(true);
    expect(store.progress.teacher.pieces).toEqual([PIECE]);
    expect(ownById(PIECE.id)).toEqual(PIECE);
  });

  it('splits the names of notes from their showing on the keys, once one setting', () => {
    const from = (labels: unknown) => {
      store.reset();
      importState(JSON.stringify({ app: 'keyfall', settings: { labels }, progress: {} }));
      const { names, labels: shown } = store.settings;
      return [names, shown];
    };
    expect(from('solfege')).toEqual(['solfege', true]);
    expect(from('letters')).toEqual(['letters', true]);
    expect(from('none')).toEqual(['letters', false]);
    expect(from(undefined)).toEqual(['letters', true]);
    store.reset();
    store.setSettings({ names: 'solfege', labels: false });
    const file = exportState();
    store.reset();
    importState(file);
    expect(store.settings).toMatchObject({ names: 'solfege', labels: false });
  });

  it('turns down anything else and keeps what is there', () => {
    store.reset();
    store.setSettings({ dailyGoal: 30 });
    expect(importState('not json')).toBe(false);
    expect(importState(JSON.stringify({ settings: {}, progress: {} }))).toBe(false);
    expect(importState(JSON.stringify({ app: 'keyfall', settings: {}, progress: { days: [] } }))).toBe(false);
    expect(store.settings.dailyGoal).toBe(30);
  });
});

describe('evidence', () => {
  it('adds a run by its day, signs off and takes back, and ticks blocks', () => {
    store.reset();
    recordRun('twinkle', { score: 0.9, good: true }, '2026-12-14');
    recordRun('twinkle', { score: 0.5, good: false }, '2026-12-15');
    expect(store.progress.runs.twinkle).toMatchObject({ good: ['2026-12-14'], times: 1, last: { on: '2026-12-15', score: 0.5, good: false }, tries: 2 });
    // Straight after itself a good run doesn't count again; after a lesson it does.
    recordRun('twinkle', { score: 0.9, good: true }, '2026-12-15');
    recordRun('twinkle', { score: 0.9, good: true }, '2026-12-15');
    expect(store.progress.runs.twinkle.times).toBe(2);
    recordLesson('find-c', 3, '2026-12-15');
    recordRun('twinkle', { score: 0.9, good: true }, '2026-12-15');
    expect(store.progress.runs.twinkle).toMatchObject({ good: ['2026-12-14', '2026-12-15'], times: 3 });
    signOff('twinkle', true, '2026-12-16');
    expect(store.progress.signed).toEqual({ twinkle: '2026-12-16' });
    signOff('twinkle', false);
    expect(store.progress.signed).toEqual({});
    savePlan({ on: '2026-12-16', blocks: [{ id: 'video', kind: 'video', view: 'body', minutes: 2 }] });
    finishBlock('video');
    expect(store.progress.plan?.blocks[0].done).toBe(true);
    savePlan({ on: '2026-12-16', blocks: [{ id: 'test-keyboard', kind: 'test', unit: 'keyboard', minutes: 8 }] });
    saveCheck('keyboard', { on: '2026-12-16', marks: 88, best: 88 });
    expect(store.progress.plan?.blocks[0].done).toBe(true);
  });
});

describe('teacher', () => {
  it('files a lesson with its notes and tasks, and unticks the tasks for the next weeks', () => {
    store.reset();
    updateTeacher((t) => ({ ...t, notes: ' Wrist level. ', tasks: [{ id: 'a', text: 'C major scale', done: true }] }));
    finishTeacherLesson('2026-12-14');
    const t = store.progress.teacher;
    expect(t.lessons).toEqual([{ on: '2026-12-14', notes: 'Wrist level.', tasks: [{ id: 'a', text: 'C major scale', done: true }] }]);
    expect(t.notes).toBe('');
    expect(t.tasks).toEqual([{ id: 'a', text: 'C major scale', done: false }]);
  });

  it('sets a piece, puts it next in the plan, and takes it back', () => {
    store.reset();
    savePlan({ on: '2026-12-16', blocks: [{ id: 'video', kind: 'video', view: 'body', minutes: 2, done: true }, { id: 'lesson-beat', kind: 'lesson', lesson: 'beat', minutes: 8 }] });
    const plan = () => store.progress.plan!.blocks.map((b) => (b.kind === 'piece' ? b.piece : b.id));
    addPiece(PIECE);
    expect(plan()).toEqual(['video', PIECE.id, 'lesson-beat']);
    recordRun(PIECE.id, { score: 0.9, good: true }, '2026-12-16');
    // The same title again: the new notes, with what practice has shown so far.
    addPiece({ ...PIECE, bpm: 100 });
    expect(store.progress.teacher.pieces.map((p) => p.bpm)).toEqual([100]);
    expect(store.progress.runs[PIECE.id].times).toBe(1);
    expect(plan()).toEqual(['video', PIECE.id, 'lesson-beat']);
    removePiece(PIECE.id);
    expect(store.progress.teacher.pieces).toEqual([]);
    expect(plan()).toEqual(['video', 'lesson-beat']);
  });

  it('keeps how the rounds of a piece went, and ticks it off the plan', () => {
    store.reset();
    savePlan({ on: '2026-12-16', blocks: [{ id: 'lesson-beat', kind: 'lesson', lesson: 'beat', minutes: 8 }] });
    addPiece(PIECE);
    saveRound(PIECE.id, 0, 3, { good: true, cold: true }, '2026-12-16');
    saveRound(PIECE.id, 1, 3, { good: false, cold: true }, '2026-12-16');
    saveRound(PIECE.id, 1, 3, { good: true, cold: false }, '2026-12-16');
    expect(store.progress.rounds).toEqual({ [PIECE.id]: { '2026-12-16': ['first', 'later', null] } });
    finishPiece(PIECE.id);
    expect(store.progress.plan!.blocks.map((b) => !!b.done)).toEqual([true, false]);
    const copy = exportState();
    store.reset();
    importState(copy);
    expect(store.progress.rounds[PIECE.id]['2026-12-16']).toEqual(['first', 'later', null]);
  });

  it('sets and clears a mark', () => {
    store.reset();
    markSkill('tech.hand-shape', 'secure', '2026-12-14');
    expect(store.progress.teacher.marks).toEqual({ 'tech.hand-shape': { level: 'secure', on: '2026-12-14' } });
    markSkill('tech.hand-shape', null);
    expect(store.progress.teacher.marks).toEqual({});
  });
});
