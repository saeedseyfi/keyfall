import { describe, expect, it } from 'vitest';
import { buildScore } from '../music/parse';
import { judgeTouch, type Touch } from './touch';

const score = (rh: string) => buildScore({ id: 't', title: 't', composer: 't', level: 1, bpm: 60, time: [4, 4], rh }).score;

/** Plays every note on the beat at 60 bpm, with the given velocity and held for `hold` of its length. */
function play(rh: string, velocity: (i: number) => number, hold: (i: number) => number) {
  const s = score(rh);
  const touch = new Map<number, Touch>();
  s.notes.forEach((n, i) => touch.set(n.id, { velocity: velocity(i), down: n.start * 1000, up: n.start * 1000 + hold(i) * n.dur * 1000 }));
  return judgeTouch(s, touch, 1000);
}

describe('judgeTouch', () => {
  it('hears a change of dynamic in the velocities', () => {
    const rh = '!p C4q D4 E4 F4 | !f G4w';
    expect(play(rh, (i) => (i < 4 ? 0.35 : 0.8), () => 1).dynamics).toEqual({ right: 1, total: 1 });
    expect(play(rh, () => 0.6, () => 1).dynamics).toEqual({ right: 0, total: 1 });
  });

  it('hears a crescendo', () => {
    const rh = '!p !< C4q D4 E4 F4 | !f G4w';
    expect(play(rh, (i) => 0.3 + i * 0.1, () => 1).dynamics?.right).toBe(2);
  });

  it('judges staccato by when the key comes up', () => {
    const rh = "C4q' D4' E4' F4' | G4w";
    expect(play(rh, () => 0.6, () => 0.3).staccato).toEqual({ right: 4, total: 4 });
    expect(play(rh, () => 0.6, () => 0.95).staccato).toEqual({ right: 0, total: 4 });
  });

  it('judges legato under a slur by the joins', () => {
    const rh = '(C4q D4 E4 F4) | G4w';
    expect(play(rh, () => 0.6, () => 1.02).legato).toEqual({ right: 3, total: 3 });
    expect(play(rh, () => 0.6, () => 0.7).legato).toEqual({ right: 0, total: 3 });
  });

  it('hears accents over the notes around them', () => {
    const rh = 'C4q> D4 E4 F4 | G4w';
    expect(play(rh, (i) => (i === 0 ? 0.85 : 0.6), () => 1).accents).toEqual({ right: 1, total: 1 });
    expect(play(rh, () => 0.6, () => 1).accents).toEqual({ right: 0, total: 1 });
  });
});
