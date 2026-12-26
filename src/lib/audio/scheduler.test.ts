import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SONGS } from '../../content/songs';
import { buildScore, scoreOf } from '../music/parse';
import type { Score, SongDef } from '../music/score';
import { PracticeSession, type SessionConfig } from '../practice/session';
import { audio } from './engine';
import { piano } from './piano';
import { Scheduler } from './scheduler';

const def: SongDef = {
  id: 'test',
  title: 'Test',
  composer: 'Test',
  level: 1,
  bpm: 60,
  time: [4, 4],
  rh: 'C4q D4 E4 F4 | G4h rh',
  lh: 'C3q D3 E3 F3 | G3h C3h',
};

/** The clock, in ms, and the notes sounded, as [key, seconds]. */
let clock = 0;
let sounded: [number, number][] = [];
beforeEach(() => {
  clock = 5000;
  sounded = [];
  audio.ctx = {
    get currentTime() {
      return clock / 1000;
    },
  } as AudioContext;
  vi.spyOn(piano, 'playNote').mockImplementation((midi, _velocity, when) => void sounded.push([midi, when]));
  vi.spyOn(piano, 'cancelScheduled').mockImplementation(() => {});
});
afterEach(() => {
  audio.ctx = null;
  vi.restoreAllMocks();
});

/** The app playing from a score, frame by frame, as on the practice screen. */
function player(score: Score, config: Partial<SessionConfig>) {
  const s = new PracticeSession(score, config);
  const scheduler = new Scheduler(s, { metronome: () => false, metronomeVolume: () => 0 });
  const run = (ms: number) => {
    for (const end = clock + ms; clock < end; ) {
      clock += 17;
      s.update(clock);
      scheduler.tick();
    }
  };
  run(50);
  return { s, run };
}

const test = () => {
  const { score, errors } = buildScore(def);
  expect(errors).toEqual([]);
  return score;
};

describe('what the app plays', () => {
  it('has every note of a piece to listen to, the first in time with the rest', () => {
    for (const song of SONGS) {
      sounded = [];
      const score = scoreOf(song);
      const { s, run } = player(score, { mode: 'listen' });
      s.play(clock);
      while (s.playing) run(1000);
      expect(sounded.map(([midi]) => midi), song.id).toEqual(score.notes.map((n) => n.midi));
      // In beats from the first note, to a few hundredths.
      const beats = sounded.map(([, at]) => (at - sounded[0][1]) * s.beatsPerSecond);
      expect(Math.max(...beats.map((b, i) => Math.abs(b - (score.notes[i].start - score.notes[0].start)))), song.id).toBeLessThan(0.05);
    }
  });

  it('has the notes of a loop, and no others, each time round', () => {
    const { s, run } = player(test(), { mode: 'listen', loop: { start: 4, end: 6 } });
    s.seek(4);
    s.play(clock);
    run(5000);
    expect(sounded.map(([midi]) => midi)).toEqual([55, 67, 55, 67, 55, 67]);
  });

  it('plays the other hand with each note it waited for', () => {
    const { s, run } = player(test(), { mode: 'wait', hands: 'R', accompany: true });
    for (const key of [60, 62, 64, 65, 67]) {
      run(1500);
      s.noteOn(key, clock);
    }
    run(5000);
    expect(sounded.map(([midi]) => midi)).toEqual([48, 50, 52, 53, 55, 48]);
  });

  it('leaves out what a key played early jumped over', () => {
    const { score } = buildScore({ ...def, rh: 'C4q D4 E4 F4', lh: 'C3h E3h' });
    const { s, run } = player(score, { mode: 'wait', hands: 'L', accompany: true });
    s.noteOn(48, clock);
    run(300);
    s.noteOn(52, clock);
    run(3000);
    expect(sounded.map(([midi]) => midi)).toEqual([60, 64, 65]);
  });
});
