import { describe, expect, it } from 'vitest';
import { buildScore } from '../music/parse';
import type { SongDef } from '../music/score';
import { HIT, MISSED, PENDING, PracticeSession, SKIPPED, SONG_GOAL, clickUnit, starCap, starsFor, type Judgement, type RunResult } from './session';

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
    s.onPass((n) => passes.push(n));
    s.setConfig({ loop: { start: 0, end: 4 } });
    s.play(0);
    run(s, 0, 4200);
    expect(passes).toEqual([1]);
    expect(s.pos).toBeLessThan(0.5);
    expect(s.status[0]).toBe(PENDING);
    expect(s.lastPassAccuracy).toBe(0);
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
