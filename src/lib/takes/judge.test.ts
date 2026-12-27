import { describe, expect, it } from 'vitest';
import { renderTake } from '../audio/render';
import { scoreOf } from '../music/parse';
import type { SongDef } from '../music/score';
import { Ear } from './hear';
import { read, spokenOver } from './judge';

let made = 0;
const def = (rh: string, lh?: string): SongDef => ({ id: `take-${made++}`, title: 'T', composer: '', level: 1, bpm: 100, time: [4, 4], rh, lh });

interface Played {
  midi: number;
  /** In beats at 100 a minute, or in seconds from `late` on. */
  at: number;
  dur?: number;
  velocity?: number;
}

/** The notes on the synthesised piano as a phone would record them, with half a second before and some room noise, or none. */
function record(notes: Played[], noise = 0.002) {
  const take = notes.map((n) => ({ midi: n.midi, velocity: n.velocity ?? 0.6, at: 600 + n.at * 600, end: 600 + (n.at + (n.dur ?? 0.95)) * 600 }));
  const full = renderTake(take);
  const samples = new Int16Array(full.length);
  let seed = 1;
  for (let i = 0; i < full.length; i++) {
    seed = (seed * 48271) % 2147483647;
    samples[i] = Math.round(Math.max(-1, Math.min(1, full[i] * 0.3 + (seed / 2147483647 - 0.5) * noise)) * 32767);
  }
  return new Ear(samples, 32000);
}

const TUNE = def('C4q D4 E4 F4 | G4 F4 E4 D4 | C4 E4 G4 E4 | C4w');
const TUNE_KEYS = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 64, 60];
const plain = (): Played[] => TUNE_KEYS.map((midi, i) => ({ midi, at: i }));

const verdicts = (r: ReturnType<typeof read>) => r.notes.map((n) => n.verdict[0]).join('');

describe('reading a take', () => {
  it('hears every note of a faultless one, and its tempo', () => {
    const r = read(record(plain()), scoreOf(TUNE), 100);
    expect(verdicts(r)).toBe('r'.repeat(13));
    expect(r.accuracy).toBe(1);
    expect(r.extra).toEqual([]);
    expect(r.stops).toEqual([]);
    expect(r.restarts).toEqual([]);
    expect(r.bpm).toBeGreaterThan(97);
    expect(r.bpm).toBeLessThan(103);
  });

  it('follows a slower tempo than the written one', () => {
    const r = read(record(plain().map((n) => ({ ...n, at: n.at * 1.6 }))), scoreOf(TUNE), 100);
    expect(r.accuracy).toBe(1);
    expect(r.bpm).toBeGreaterThan(60);
    expect(r.bpm).toBeLessThan(65);
  });

  it('leaves keys that belong nowhere out where the player spoke, but not the notes missed', () => {
    const r = read(record([...plain().filter((_, i) => i !== 9), { midi: 73, at: 5.5 }]), scoreOf(TUNE), 100);
    expect(r.extra.map((x) => x.midi)).toEqual([73]);
    expect(r.accuracy).toBeCloseTo(12 / 13.5);
    // Spoken over, it may have been the voice, which also covers how loud the notes were.
    const said = spokenOver({ ...r, touch: { dynamics: { right: 0, total: 2 } } });
    expect(said.extra).toEqual([]);
    expect(said.touch).toEqual({});
    expect(said.accuracy).toBeCloseTo(12 / 13);
    expect(verdicts(said)).toBe(verdicts(r));
  });

  it('names a wrong key and finds a note left out', () => {
    const notes = plain();
    notes[4].midi = 69;
    const r = read(record(notes.filter((_, i) => i !== 9)), scoreOf(TUNE), 100);
    expect(r.notes[4]).toMatchObject({ verdict: 'wrong', played: 69 });
    expect(r.notes[9].verdict).toBe('missed');
    expect(r.notes.filter((n) => n.verdict === 'right')).toHaveLength(11);
  });

  it('does not take a note ringing on for the same one struck again', () => {
    const tune = scoreOf(def('C4q C4 G4 G4 | A4 A4 G4 G4 | F4 F4 E4 E4 | D4w'));
    const keys = [60, 60, 67, 67, 69, 69, 67, 67, 65, 65, 64, 64, 62].map((midi, at) => ({ midi, at }));
    expect(verdicts(read(record(keys, 0), tune, 100))).toBe('r'.repeat(13));
    for (const k of [1, 3, 5, 7, 9, 11]) {
      const r = read(record(keys.filter((_, i) => i !== k), 0), tune, 100);
      expect(verdicts(r)).toBe(`${'r'.repeat(k)}m${'r'.repeat(12 - k)}`);
    }
  });

  it('hears a rhythm played wrong, though every key is right', () => {
    const tune = scoreOf(def('C4q D4 E4h | F4q E4 D4h | E4q F4 G4h | C4w'));
    const keys = [60, 62, 64, 65, 64, 62, 64, 65, 67, 60];
    const play = (beats: number[]) => {
      let at = 0;
      const notes = keys.map((midi, i) => ({ midi, at: (at += i ? beats[i - 1] : 0), dur: 0.95 * (beats[i] ?? 4) }));
      return read(record(notes), tune, 100);
    };
    expect(play([1, 1, 2, 1, 1, 2, 1, 1, 2])).toMatchObject({ accuracy: 1, stops: [], rhythm: { right: 9, total: 9, off: [] } });
    const halves = play([1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(halves).toMatchObject({ accuracy: 1, stops: [], rhythm: { misread: { beats: 2, written: 'note', long: false, at: 2 } } });
    // The tempo is the one the other notes keep.
    expect(halves.bpm).toBeGreaterThan(90);
    expect(halves.bpm).toBeLessThan(110);
  });

  it('finds a stop and where it was', () => {
    const r = read(record(plain().map((n, i) => ({ ...n, at: n.at + (i >= 8 ? 3 : 0) }))), scoreOf(TUNE), 100);
    expect(r.accuracy).toBe(1);
    expect(r.stops).toHaveLength(1);
    expect(r.stops[0].beat).toBe(8);
    expect(r.stops[0].seconds).toBeGreaterThan(1.5);
  });

  it('follows the player back to repeat a bar, and counts the notes put right', () => {
    const notes = plain().slice(0, 7);
    notes[6].midi = 65;
    const again = plain().slice(4).map((n) => ({ ...n, at: n.at + 4 }));
    const r = read(record([...notes, ...again]), scoreOf(TUNE), 100);
    expect(r.restarts).toHaveLength(1);
    expect(r.restarts[0].to).toBe(4);
    expect(verdicts(r)).toBe('r'.repeat(13));
  });

  it('hears both hands, and leaves open an octave it cannot tell apart', () => {
    const both = def('E4q F4 G4 E4 | C4w', 'C3h B2 | C3w');
    const r = read(
      record([...[64, 65, 67, 64].map((midi, i) => ({ midi, at: i })), { midi: 60, at: 4, dur: 3.9 }, { midi: 48, at: 0, dur: 1.9 }, { midi: 47, at: 2, dur: 1.9 }, { midi: 48, at: 4, dur: 3.9 }]),
      scoreOf(both),
      100,
    );
    expect(r.notes.every((n) => n.verdict === 'right' || n.verdict === 'unsure')).toBe(true);
    expect(r.accuracy).toBe(1);
    const alone = read(record([64, 65, 67, 64, 60].map((midi, i) => ({ midi, at: i }))), scoreOf(both), 100, 'R');
    expect(alone.notes).toHaveLength(5);
    expect(alone.accuracy).toBe(1);
  });

  it('hears the dynamics, and joined from detached', () => {
    const marked = def("!p C4q' D4' E4' F4' | !f (G4q F4 E4 D4) | C4w");
    const play = (soft: number, loud: number, short: number, joined: number) =>
      read(
        record([
          ...[60, 62, 64, 65].map((midi, i) => ({ midi, at: i, dur: short, velocity: soft })),
          ...[67, 65, 64, 62].map((midi, i) => ({ midi, at: 4 + i, dur: joined, velocity: loud })),
          { midi: 60, at: 8, dur: 3, velocity: loud },
        ]),
        scoreOf(marked),
        100,
      ).touch;
    expect(play(0.35, 0.85, 0.35, 1)).toEqual({ dynamics: { right: 1, total: 1 }, staccato: { right: 4, total: 4 }, legato: { right: 3, total: 3 } });
    expect(play(0.6, 0.6, 1, 0.5)).toEqual({ dynamics: { right: 0, total: 1 }, staccato: { right: 0, total: 4 }, legato: { right: 0, total: 3 } });
  });

  it('does not take a chord for playing louder', () => {
    const chords = def('!p C4q D4 E4 F4 | !f C4+E4+G4q C4+F4+A4 C4+E4+G4 B3+D4+G4');
    const play = (soft: number, loud: number) =>
      read(
        record([
          ...[60, 62, 64, 65].map((midi, at) => ({ midi, at, velocity: soft })),
          ...[[60, 64, 67], [60, 65, 69], [60, 64, 67], [59, 62, 67]].flatMap((c, i) => c.map((midi) => ({ midi, at: 4 + i, velocity: loud }))),
        ]),
        scoreOf(chords),
        100,
      ).touch.dynamics;
    expect(play(0.6, 0.6)).toEqual({ right: 0, total: 1 });
    expect(play(0.45, 0.8)).toEqual({ right: 1, total: 1 });
  });

  it('says nothing was played over silence', () => {
    const r = read(new Ear(new Int16Array(64000), 32000), scoreOf(TUNE), 100);
    expect(r.accuracy).toBe(0);
    expect(r.notes.every((n) => n.verdict === 'missed')).toBe(true);
  });
});
