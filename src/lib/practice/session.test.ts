import { describe, expect, it } from 'vitest';
import { buildScore } from '../music/parse';
import type { SongDef } from '../music/score';
import {
  HIT,
  MISSED,
  PENDING,
  PracticeSession,
  SKIPPED,
  SONG_GOAL,
  WINDOWS,
  clickUnit,
  starCap,
  starsFor,
  windowsFor,
  type Goal,
  type Judgement,
  type RunResult,
  type SessionConfig,
} from './session';

const def: SongDef = {
  id: 'test',
  title: 'Test',
  composer: 'Test',
  level: 1,
  bpm: 60, // one beat per second keeps the arithmetic readable
  time: [4, 4],
  rh: 'C4q D4 E4 F4 | G4+B4h C5h',
  lh: 'C3w | G2h C3h',
};

function setup(config = {}) {
  const { score, errors } = buildScore(def);
  expect(errors).toEqual([]);
  const s = new PracticeSession(score, config);
  const judged: Judgement[] = [];
  const finished: RunResult[] = [];
  s.onJudgement((j) => judged.push(j));
  s.onFinish((r) => finished.push(r));
  return { s, score, judged, finished };
}

/** Advances the session clock in 10 ms frames. */
function run(s: PracticeSession, fromMs: number, toMs: number) {
  for (let t = fromMs; t <= toMs; t += 10) s.update(t);
  return toMs;
}

/** The right hand's notes as [ms, key], each on its beat. */
const RH_PRESSES: [number, number][] = [
  [0, 60],
  [1000, 62],
  [2000, 64],
  [3000, 65],
  [4000, 67],
  [4000, 71],
  [6000, 72],
];

/** A right-hand session against a goal, played through in Play mode; `during` runs after the second note. */
function playThrough(config: Partial<SessionConfig>, goal: Goal, during?: (s: PracticeSession) => void): RunResult {
  const { score } = setup();
  const s = new PracticeSession(score, { mode: 'play', hands: 'R', countIn: false, ...config }, goal);
  const finished: RunResult[] = [];
  s.onFinish((r) => finished.push(r));
  s.play(0);
  let t = 0;
  RH_PRESSES.forEach(([at, midi], i) => {
    t = run(s, t, at);
    s.noteOn(midi, at);
    if (i === 1) during?.(s);
  });
  run(s, t, 9000);
  expect(finished.length).toBe(1);
  return finished[0];
}

const RH_GOAL: Goal = { mode: 'play', hands: 'R', tempo: 1 };

describe('wait mode', () => {
  it('holds the transport at the next note until it is played', () => {
    const { s } = setup({ mode: 'wait', hands: 'R' });
    s.play(0);
    run(s, 0, 500);
    expect(s.pos).toBe(0);
    expect(s.waiting).toBe(true);
    expect(s.noteOn(60)?.kind).toBe('hit');
    let t = run(s, 510, 1500);
    expect(s.pos).toBe(1); // stopped again at D4
    expect(s.noteOn(61)?.kind).toBe('wrong');
    expect(s.noteOn(62)?.kind).toBe('hit');
    t = run(s, t, t + 3000);
    expect(s.pos).toBe(2);
    expect(s.stats.wrong).toBe(1);
  });

  it('needs every note of a chord', () => {
    const { s } = setup({ mode: 'wait', hands: 'R' });
    s.play(0);
    for (const m of [60, 62, 64, 65]) s.noteOn(m);
    run(s, 0, 5000);
    expect(s.pos).toBe(4);
    expect(s.noteOn(67)?.kind).toBe('hit');
    run(s, 5010, 6000);
    expect(s.pos).toBe(4);
    s.noteOn(71);
    run(s, 6010, 8000);
    expect(s.pos).toBe(6);
  });

  it('jumps ahead when you play early and starts when paused', () => {
    const { s } = setup({ mode: 'wait', hands: 'R' });
    expect(s.playing).toBe(false);
    s.noteOn(60);
    expect(s.playing).toBe(true);
    s.noteOn(62);
    expect(s.pos).toBe(1);
  });

  it('counts through a rest before it takes the next note', () => {
    const { score } = buildScore({ ...def, rh: 'C4q D4 rh | E4q F4 G4h', lh: undefined });
    const s = new PracticeSession(score, { mode: 'wait' });
    s.noteOn(60, 0);
    s.noteOn(62, 0); // early is fine where no rest comes between
    expect(s.pos).toBe(1);
    const counted: number[] = [];
    let now = 0;
    const until = (beat: number) => {
      while (s.pos < beat - 1e-9) {
        s.update((now += 10));
        if (s.countedBeat !== (counted.at(-1) ?? 0)) counted.push(s.countedBeat);
      }
    };
    until(3.5);
    // Neither right nor wrong: the rest goes on.
    expect([s.currentStep(), s.wouldCredit(64, now), s.noteOn(64, now), s.noteOn(65, now)]).toEqual([null, false, null, null]);
    expect(s.pos).toBeCloseTo(3.5);
    // As early as a note may come in time.
    until(4 - WINDOWS.ok / 1000);
    expect(s.currentStep()?.time).toBe(4);
    until(4);
    expect(counted).toEqual([3, 4, 0]);
    expect(s.waiting).toBe(true);
    expect(s.noteOn(64, now)?.kind).toBe('hit');
    expect(s.stats).toMatchObject({ hit: 3, wrong: 0 });
  });

  it('lights the notes after a long one once they are due, and takes them before', () => {
    const { score } = buildScore({ ...def, rh: 'C4h F4+A4q E4', lh: undefined });
    const begun = () => {
      const s = new PracticeSession(score, { mode: 'wait' });
      expect(s.litStep()?.time).toBe(0);
      s.noteOn(60, 0);
      expect([s.litStep(), s.currentStep()?.time]).toEqual([null, 2]);
      return s;
    };
    const s = begun();
    run(s, 0, 1700);
    expect(s.litStep()).toBeNull();
    run(s, 1710, 1800);
    expect(s.litStep()?.time).toBe(2);

    const ahead = begun();
    expect(ahead.noteOn(65, 0)?.kind).toBe('hit');
    expect(ahead.litStep()?.time).toBe(2); // with one of its keys still to play
    ahead.noteOn(69, 0);
    // After a quarter note at once, for time to find the key.
    expect(ahead.litStep()?.time).toBe(3);
  });

  it('starts with any first note, whatever rests come before it', () => {
    const { score } = buildScore({ ...def, rh: 'rh E4h | C4w', lh: undefined });
    const s = new PracticeSession(score, { mode: 'wait' });
    expect(s.noteOn(64)?.kind).toBe('hit');
    expect(s.pos).toBe(2);
  });

  it('finishes with a result once the last note is played', () => {
    const { s, finished } = setup({ mode: 'wait', hands: 'R' });
    s.play(0);
    let t = 0;
    for (const m of [60, 62, 64, 65, 67, 71, 72]) {
      s.noteOn(m);
      t = run(s, t, t + 2500);
    }
    s.noteOn(50);
    t = run(s, t, t + 3000);
    expect(finished.length).toBe(1);
    expect(finished[0].hit).toBe(7);
    expect(finished[0].complete).toBe(true);
    // The stray press came after the last note, so it is not counted.
    expect(finished[0].accuracy).toBe(1);
    expect(finished[0].stars).toBe(3);
  });

  it('marks the other hand as accompaniment', () => {
    const { s } = setup({ mode: 'wait', hands: 'R' });
    expect(s.autoNotesIn(0, 8).map((n) => n.midi)).toEqual([48, 43, 48]);
    s.setConfig({ accompany: false });
    expect(s.autoNotesIn(0, 8)).toEqual([]);
  });
});

describe('play mode', () => {
  it('counts in, then grades timing', () => {
    const { s } = setup({ mode: 'play', hands: 'R', countIn: true });
    s.play(0);
    expect(s.countingIn).toBe(true);
    expect(s.noteOn(60, 0)).toBeNull();
    let t = run(s, 0, 4000);
    expect(s.countingIn).toBe(false);
    expect(s.pos).toBeCloseTo(0, 5);
    expect(s.noteOn(60, t + 30)?.kind).toBe('perfect');
    t = run(s, t, 5100); // pos ~1.1
    const late = s.noteOn(62, t);
    expect(late?.kind).toBe('good');
    expect(late?.offsetMs).toBeCloseTo(100, 0);
    expect(s.noteOn(70, t)?.kind).toBe('wrong');
  });

  it('counts a first note struck a little before the count-in is over, and no other key', () => {
    const { s, judged } = setup({ mode: 'play', hands: 'R' });
    s.play(0);
    run(s, 0, 3700);
    expect(s.countingIn).toBe(true);
    expect(s.noteOn(60, 3700)).toBeNull(); // 300 ms early
    run(s, 3710, 3900);
    expect(s.noteOn(62, 3900)).toBeNull();
    expect(s.noteOn(60, 3900)?.kind).toBe('good');
    expect(judged[0].offsetMs).toBeCloseTo(-100);
    run(s, 3910, 4500);
    expect(s.stats).toMatchObject({ hit: 1, missed: 0, wrong: 0 });
  });

  it('marks notes you skip as missed and finishes after the end', () => {
    const { s, finished } = setup({ mode: 'play', hands: 'R', countIn: false });
    s.play(0);
    s.noteOn(60, 0);
    run(s, 0, 9000);
    expect(finished.length).toBe(1);
    const r = finished[0];
    expect(r.hit).toBe(1);
    expect(r.missed).toBe(6);
    expect(r.total).toBe(7);
    const idOf = (midi: number) => s.score.notes.find((n) => n.midi === midi)!.id;
    expect(s.status[idOf(60)]).toBe(HIT);
    expect(s.status[idOf(64)]).toBe(MISSED);
    expect(s.status[idOf(48)]).toBe(PENDING); // left hand is accompaniment
  });

  it('subtracts input latency', () => {
    const { s } = setup({ mode: 'play', hands: 'R', countIn: false, latencyMs: 150 });
    s.play(0);
    const t = run(s, 0, 1150);
    expect(s.noteOn(62, t)?.kind).toBe('perfect');
  });

  it('keeps a note open until a late report of it can arrive', () => {
    // C4 struck 180 ms late, reported 95 ms after that and dated back to the strike.
    const late = setup({ mode: 'play', hands: 'R', countIn: false });
    late.s.play(0);
    run(late.s, 0, 280);
    expect(late.s.noteOn(60, 180)?.kind).toBe('wrong');
    expect(late.s.stats.missed).toBe(1);

    const open = setup({ mode: 'play', hands: 'R', countIn: false, inputDelayMs: 120 });
    open.s.play(0);
    run(open.s, 0, 280);
    expect(open.s.noteOn(60, 180)?.kind).toBe('ok');
    run(open.s, 290, 1400);
    expect(open.s.stats).toMatchObject({ hit: 1, missed: 1 }); // D4 went by unplayed
  });

  it('judges by the timing windows it is given', () => {
    expect(windowsFor(1)).toBe(WINDOWS);
    expect(windowsFor(0)).toBe(WINDOWS);
    expect(windowsFor(9)).toEqual({ perfect: 45, good: 90, ok: 135 });

    const loose = setup({ mode: 'play', hands: 'R', countIn: false });
    loose.s.play(0);
    expect(loose.s.noteOn(60, run(loose.s, 0, 150))?.kind).toBe('ok');

    const strict = setup({ mode: 'play', hands: 'R', countIn: false, windows: windowsFor(4) });
    strict.s.play(0);
    expect(strict.s.noteOn(60, run(strict.s, 0, 150))?.kind).toBe('wrong');
    expect(strict.s.stats.missed).toBe(1); // C4 closed 135 ms after its beat
    expect(strict.s.noteOn(62, run(strict.s, 160, 1100))?.kind).toBe('ok');
    expect(strict.s.noteOn(64, run(strict.s, 1110, 2080))?.kind).toBe('good');
    expect(strict.s.noteOn(65, run(strict.s, 2090, 3040))?.kind).toBe('perfect');
  });
});

describe('stars against a goal', () => {
  it('caps the stars of an easier setup than the goal', () => {
    const full = { mode: 'play', hands: 'both', tempo: 1 } as const;
    expect(starCap(full, SONG_GOAL, 2)).toEqual({ max: 3, reason: null });
    expect(starCap({ ...full, mode: 'wait' }, SONG_GOAL, 2)).toEqual({ max: 1, reason: 'mode' });
    expect(starCap({ ...full, tempo: 0.8 }, SONG_GOAL, 2)).toEqual({ max: 2, reason: 'tempo' });
    expect(starCap({ ...full, tempo: 0.7 }, SONG_GOAL, 2)).toEqual({ max: 1, reason: 'tempo' });
    expect(starCap({ ...full, hands: 'R' }, SONG_GOAL, 2)).toEqual({ max: 2, reason: 'hands' });
    expect(starCap({ ...full, hands: 'R' }, SONG_GOAL, 1)).toEqual({ max: 3, reason: null });
  });

  it('takes a lesson step’s preset as its goal', () => {
    const step = { mode: 'wait', hands: 'R', tempo: 0.7 } as const;
    expect(starCap(step, step, 2)).toEqual({ max: 3, reason: null });
    expect(starCap({ ...step, mode: 'play', tempo: 1, hands: 'both' }, step, 2)).toEqual({ max: 3, reason: null });
    expect(starCap({ ...step, hands: 'L' }, step, 2)).toEqual({ max: 2, reason: 'hands' });
    expect(starCap({ ...step, tempo: 0.5 }, step, 2)).toEqual({ max: 1, reason: 'tempo' });
  });

  it('caps the stars of a run with more help than the goal', () => {
    const full = { mode: 'play', hands: 'both', tempo: 1 } as const;
    const sheet: Goal = { ...full, guide: 'sheet' };
    expect(starCap({ ...full, guide: 'sheet' }, sheet, 2)).toEqual({ max: 3, reason: null });
    expect(starCap({ ...full, guide: 'lights' }, sheet, 2)).toEqual({ max: 2, reason: 'guide' });
    expect(starCap({ ...full, guide: 'notes' }, sheet, 2)).toEqual({ max: 1, reason: 'guide' });
    expect(starCap({ ...full, guide: 'notes' }, SONG_GOAL, 2)).toEqual({ max: 2, reason: 'guide' });
    expect(starCap({ ...full, guide: 'lights' }, SONG_GOAL, 2)).toEqual({ max: 3, reason: null });
    expect(starCap({ ...full, guide: 'notes' }, full, 2)).toEqual({ max: 3, reason: null });
    // The lowest cap counts.
    expect(starCap({ ...full, tempo: 0.8, guide: 'notes' }, sheet, 2)).toEqual({ max: 1, reason: 'guide' });
    expect(starCap({ ...full, tempo: 0.7, guide: 'lights' }, sheet, 2)).toEqual({ max: 1, reason: 'tempo' });
  });

  it('counts the most help shown while a run is under way', () => {
    const goal: Goal = { ...RH_GOAL, guide: 'sheet' };
    expect(playThrough({ guide: 'sheet' }, goal)).toMatchObject({ stars: 3, guide: 'sheet' });
    expect(playThrough({ guide: 'lights' }, goal)).toMatchObject({ stars: 2, capped: 'guide', guide: 'lights' });
    // Falling notes shown for a moment mid-run count, though hidden again.
    const peek = (s: PracticeSession) => {
      s.setConfig({ guide: 'notes' });
      s.setConfig({ guide: 'sheet' });
    };
    expect(playThrough({ guide: 'sheet' }, goal, peek)).toMatchObject({ stars: 1, capped: 'guide', guide: 'notes' });

    // Help put away before the run begins, or before starting over, doesn't count.
    const { score } = setup();
    const s = new PracticeSession(score, { mode: 'play', hands: 'R', countIn: false, guide: 'notes' }, goal);
    s.setConfig({ guide: 'sheet' });
    expect(s.result().guide).toBe('sheet');
    s.play(0);
    run(s, 0, 500);
    s.setConfig({ guide: 'notes' });
    s.setConfig({ guide: 'sheet' });
    expect(s.result().guide).toBe('notes');
    s.restart();
    expect(s.result().guide).toBe('sheet');
  });

  it('reports the cap in the result', () => {
    const { score } = setup();
    const s = new PracticeSession(score, { mode: 'wait', hands: 'R' }, SONG_GOAL);
    const finished: RunResult[] = [];
    s.onFinish((r) => finished.push(r));
    s.play(0);
    let t = 0;
    for (const m of [60, 62, 64, 65, 67, 71, 72]) {
      s.noteOn(m);
      t = run(s, t, t + 2500);
    }
    expect(finished[0].accuracy).toBe(1);
    expect(finished[0].stars).toBe(1);
    expect(finished[0].capped).toBe('mode');
  });
});

describe('timing', () => {
  it('keeps the offset of each note played in time, in score order', () => {
    const { s, finished } = setup({ mode: 'play', hands: 'R', countIn: false });
    s.play(0);
    s.noteOn(60, 0);
    run(s, 0, 4030);
    s.noteOn(71, 4030);
    s.noteOn(67, 4060);
    run(s, 4060, 9000);
    const { timing } = finished[0];
    expect(timing.map((x) => x.id)).toEqual([1, 6, 7]);
    expect(timing.map((x) => Math.round(x.offsetMs))).toEqual([0, 60, 30]);
  });

  it('keeps none in wait mode', () => {
    const { s } = setup({ mode: 'wait', hands: 'R' });
    s.play(0);
    s.noteOn(60);
    expect(s.result().timing).toEqual([]);
  });
});

describe('wouldCredit', () => {
  it('in wait mode, answers for the keys of the current step', () => {
    const { s } = setup({ mode: 'wait', hands: 'R' });
    s.play(0);
    expect([60, 62, 48].map((m) => s.wouldCredit(m))).toEqual([true, false, false]);
    s.noteOn(60);
    expect([60, 62].map((m) => s.wouldCredit(m))).toEqual([false, true]);
    expect(s.stats.wrong).toBe(0);
  });

  it('in play mode, answers for pending notes within the timing window, without judging', () => {
    const { s } = setup({ mode: 'play', hands: 'R', countIn: false });
    s.play(0);
    const t = run(s, 0, 900);
    expect(s.wouldCredit(62, t)).toBe(true); // 100 ms early
    expect(s.wouldCredit(62, t - 400)).toBe(false); // 500 ms early
    expect(s.wouldCredit(64, t)).toBe(false); // a beat and more away
    expect(s.wouldCredit(60, t)).toBe(false); // already missed
    expect(s.stats.wrong).toBe(0);
    expect(s.noteOn(62, t)?.kind).toBe('good');
    expect(s.wouldCredit(62, t)).toBe(false);
  });

  it('answers no while counting in or listening', () => {
    const counting = setup({ mode: 'play', hands: 'R', countIn: true }).s;
    counting.play(0);
    expect(counting.wouldCredit(60, 0)).toBe(false);
    expect(setup({ mode: 'listen' }).s.wouldCredit(60)).toBe(false);
  });
});

describe('loops and seeking', () => {
  it('wraps around a loop and reports each pass', () => {
    const { s } = setup({ mode: 'play', hands: 'R', countIn: false });
    const passes: number[] = [];
    s.onPass((share) => passes.push(share));
    s.setConfig({ loop: { start: 0, end: 4 } });
    s.play(0);
    run(s, 0, 4200);
    expect(passes).toEqual([0]);
    expect(s.pos).toBeLessThan(0.5);
    expect(s.status[0]).toBe(PENDING);
  });

  it('goes round a loop in wait mode with its first note, once a rest at its end has passed', () => {
    const passes: number[] = [];
    const begin = (rh: string) => {
      const { score } = buildScore({ ...def, rh, lh: undefined });
      const s = new PracticeSession(score, { mode: 'wait', loop: { start: 4, end: 8 } });
      s.onPass((share) => passes.push(share));
      s.seek(4);
      for (const key of [60, 62, 64]) s.noteOn(key, 0);
      return s;
    };
    // The last note is long, but the player goes on when they like; the bar after the loop isn't asked for.
    const s = begin('G4w | C4q D4 E4h | F4w');
    expect(s.currentStep()?.time).toBe(4);
    expect(s.noteOn(60, 0)?.kind).toBe('hit');
    expect(passes).toEqual([1]);
    expect([s.pos, s.stepIdx, s.stats.hit]).toEqual([4, 1, 1]);
    // With a rest at the end, that comes first.
    const r = begin('G4w | C4q D4 E4 rq | F4w');
    expect([r.currentStep(), r.noteOn(60, 0)]).toEqual([null, null]);
    run(r, 0, 1500);
    expect([r.countedBeat, r.currentStep()]).toEqual([4, null]);
    run(r, 1510, 1900);
    expect(r.noteOn(60, 1900)?.kind).toBe('hit');
    expect(passes).toEqual([1, 1]);
  });

  it('counts in each pass, and counts notes in time as right however closely', () => {
    const { s, score } = setup({ mode: 'play', hands: 'R', countIn: true });
    const passes: number[] = [];
    s.onPass((share) => passes.push(share));
    s.setConfig({ loop: { start: 0, end: 4 } });
    s.play(0);
    let t = run(s, 0, 4000);
    expect(s.countingIn).toBe(false);
    for (const n of score.notes.filter((x) => x.hand === 'R' && x.start < 4)) {
      const at = 4000 + n.start * 1000 + 120;
      t = run(s, t, at);
      expect(s.noteOn(n.midi, at)?.kind).toBe('good');
    }
    run(s, t, 8050);
    expect(passes).toEqual([1]);
    expect(s.countingIn).toBe(true);
    expect(s.pos).toBe(0);
  });

  it('starts a fresh run when seeking', () => {
    const { s } = setup({ mode: 'play', hands: 'R', countIn: false });
    s.play(0);
    s.noteOn(70, 0);
    expect(s.stats.wrong).toBe(1);
    s.seek(4);
    expect(s.stats.wrong).toBe(0);
    expect(s.status[0]).toBe(SKIPPED);
    expect(s.runIntact).toBe(false);
  });
});

describe('listen mode', () => {
  it('plays everything and judges nothing', () => {
    const { s } = setup({ mode: 'listen' });
    expect(s.autoNotesIn(0, 1).map((n) => n.midi)).toEqual([48, 60]);
    expect(s.noteOn(60)).toBeNull();
  });
});

describe('helpers', () => {
  it('grades stars and metronome units', () => {
    expect([starsFor(0.5), starsFor(0.7), starsFor(0.9), starsFor(0.97)]).toEqual([0, 1, 2, 3]);
    expect(clickUnit([4, 4])).toBe(1);
    expect(clickUnit([6, 8])).toBe(1.5);
    expect(clickUnit([3, 8])).toBe(0.5);
    expect(clickUnit([2, 2])).toBe(2);
  });
});

describe('unison', () => {
  it('credits a note written in both hands with one press in Play mode', () => {
    const { score } = buildScore({ ...def, rh: 'C4q D4 E4 F4 | G4w', lh: 'C4q B3 A3 G3 | F3w' });
    const s = new PracticeSession(score, { mode: 'play', hands: 'both', countIn: false });
    s.play(0);
    expect(s.noteOn(60, 0)?.kind).toBe('perfect');
    expect(s.stats.hit).toBe(2);
    run(s, 0, 600);
    expect(s.stats.missed).toBe(0);
  });
});

describe('slips', () => {
  const four = buildScore({ id: 'slips', title: 's', composer: 's', level: 1, bpm: 60, time: [4, 4], rh: 'C4q D4 E4 F4 | G4q F4 E4 D4 | C4q E4 G4 E4 | C4w' }).score;

  it('counts missed notes and wrong keys by bar', () => {
    const s = new PracticeSession(four, { mode: 'play', countIn: false });
    const finished: RunResult[] = [];
    s.onFinish((r) => finished.push(r));
    s.play(0);
    let t = 0;
    for (const n of four.notes) {
      const at = n.start * 1000;
      t = run(s, t, at);
      // The third bar's E and G are left out, and a wrong key is played in the second.
      if (n.start === 9 || n.start === 10) continue;
      s.noteOn(n.midi, at);
      if (n.start === 5) s.noteOn(70, at + 300);
    }
    run(s, t, 18000);
    expect(finished[0].slips).toEqual([
      [2, 1],
      [3, 2],
    ]);
  });

  it('counts wrong keys at the note the music waits for, afresh with each run', () => {
    const s = new PracticeSession(four, { mode: 'wait' });
    s.noteOn(60, 0);
    s.noteOn(61, 10);
    s.noteOn(63, 20);
    expect(s.result().slips).toEqual([[1, 2]]);
    s.restart();
    expect(s.result().slips).toEqual([]);
  });
});
