import { describe, expect, it } from 'vitest';
import { renderTake } from '../audio/render';
import { TICK_HZ } from '../audio/ticks';
import { scoreOf } from '../music/parse';
import { review } from './review';
import { WINDOWS, type NoteTiming } from './session';

const score = scoreOf({ id: 'review', title: 'T', composer: '', level: 1, bpm: 100, time: [4, 4], rh: 'C4q D4 E4 F4 | G4 F4 E4 D4 | C4 E4 G4 E4 | C4w' });
const BEAT = 600;
/** When the first beat falls in the recordings, in ms. */
const START = 2400;

/** The tune's keys struck at these beats, as a phone would record them, with the metronome ticking beside it. */
function record(notes: { midi: number; at: number }[]) {
  const full = renderTake(notes.map((n) => ({ midi: n.midi, velocity: 0.6, at: START + n.at * BEAT, end: START + (n.at + 0.95) * BEAT })));
  const samples = new Int16Array(full.length);
  let seed = 1;
  for (let i = 0; i < full.length; i++) {
    seed = (seed * 48271) % 2147483647;
    const ms = i / 32;
    const beat = Math.floor(ms / BEAT);
    const since = (ms - beat * BEAT) / 1000;
    const hz = beat % 4 === 0 ? TICK_HZ.accent : TICK_HZ.plain;
    const tick = 0.3 * Math.min(1, since / 0.004) * Math.exp(-since * 87) * Math.sin(2 * Math.PI * hz * since);
    samples[i] = Math.round(Math.max(-1, Math.min(1, full[i] * 0.3 + tick + (seed / 2147483647 - 0.5) * 0.002)) * 32767);
  }
  return { samples, rate: 32000 };
}

const plain = () => score.notes.map((n) => ({ midi: n.midi, at: n.start }));
const look = (notes: { midi: number; at: number }[], live: NoteTiming[] = [], startMs = START, from = 0, to = score.length, aloud = false) =>
  review(record(notes), { score, isUser: () => true, from, to, msPerBeat: BEAT, windows: WINDOWS, live, startMs, aloud })!;

describe('a second look at a run', () => {
  it('counts every note of a faultless one, though the live listener heard none', () => {
    const r = look(plain());
    expect(r.stats).toMatchObject({ hit: 13, missed: 0, wrong: 0 });
    expect(r.slips).toEqual([]);
    expect(r.timing).toHaveLength(13);
  });

  it('leaves the notes heard live as they were', () => {
    const live = [0, 3, 4, 7].map((id) => ({ id, offsetMs: 90 }));
    // The player was 90 ms late throughout, and the recording's clock is off by 60.
    const r = look(plain().map((n) => ({ ...n, at: n.at + 90 / BEAT })), live, START - 60);
    expect(r.stats).toMatchObject({ hit: 13, good: 13, missed: 0 });
    for (const { offsetMs } of r.timing) expect(Math.abs(offsetMs - 90)).toBeLessThan(25);
  });

  it('counts a note left out, a wrong key and one far too late as slips', () => {
    const notes = plain();
    notes[4].midi = 69;
    notes[10].at += 0.5;
    const r = look(notes.filter((_, i) => i !== 6));
    expect(r.stats).toMatchObject({ hit: 10, missed: 3 });
    expect(r.stats.wrong).toBeGreaterThan(0);
    expect(r.slips.slice(0, 3).sort((a, b) => a - b)).toEqual([4, 6, 10]);
  });

  it('leaves out what a voice may have added, but not the notes missed', () => {
    // A key that isn't in the tune sounds between two notes, as a word can, and one note is wrong.
    const notes = [...plain(), { midi: 73, at: 5.5 }].sort((a, b) => a.at - b.at);
    notes[2] = { ...notes[2], midi: 57 };
    expect(look(notes).stats).toMatchObject({ hit: 12, missed: 1, wrong: 2 });
    const r = look(notes, [], START, 0, score.length, true);
    expect(r.stats).toMatchObject({ hit: 12, missed: 1, wrong: 0 });
    expect(r.slips).toEqual([2]);
  });

  it('reads one pass of a loop', () => {
    const pass = plain().filter((n) => n.at >= 4 && n.at < 8).map((n) => ({ ...n, at: n.at - 4 }));
    const r = look(pass, [], START, 4, 8);
    expect(r.stats).toMatchObject({ hit: 4, missed: 0, wrong: 0 });
    expect(r.timing.map((t) => t.id)).toEqual([4, 5, 6, 7]);
  });

  it('has nothing to say about silence', () => {
    expect(review({ samples: new Int16Array(64000), rate: 32000 }, { score, isUser: () => true, from: 0, to: 16, msPerBeat: BEAT, windows: WINDOWS, live: [], startMs: 0 })).toBeNull();
  });
});
