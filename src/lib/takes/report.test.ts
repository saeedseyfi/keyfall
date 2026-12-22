import { describe, expect, it } from 'vitest';
import { scoreOf } from '../music/parse';
import type { SongDef } from '../music/score';
import type { TakeNote } from '../practice/session';
import { read } from './judge';
import { keysSource } from './keys';
import { adviceFor, barsOf, beatAt, needsOf, runOf } from './report';

let made = 0;
const def = (rh: string, lh?: string): SongDef => ({ id: `report-${made++}`, title: 'T', composer: '', level: 1, bpm: 100, time: [4, 4], rh, lh });

/** Keys pressed at 100 beats a minute, from half a second in: [midi, beat, beats held, velocity]. */
const keys = (notes: [number, number, number?, number?][]): TakeNote[] =>
  notes.map(([midi, at, dur = 0.9, velocity = 0.6]) => ({ midi, velocity, at: 500 + at * 600, end: 500 + (at + dur) * 600 }));

const TUNE = scoreOf(def('C4q D4 E4 F4 | G4 F4 E4 D4 | C4 E4 G4 E4 | C4w'));
const NOTES = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 64, 60];
const plain = (): [number, number, number?, number?][] => NOTES.map((m, i) => [m, i]);

describe('a take from a MIDI keyboard', () => {
  it('reads as faultless when it is', () => {
    const r = read(keysSource(keys(plain())), TUNE, 100);
    expect(r.accuracy).toBe(1);
    expect(r.bpm).toBeCloseTo(100, 0);
    expect(runOf(r, 100, 'exercise')).toEqual({ score: 1, good: true });
    expect(adviceFor(TUNE, r, 100, 'exercise')!.text).toMatch(/^Nothing to mend/);
  });

  it('counts a note in the wrong octave against the player', () => {
    const notes = plain();
    notes[4] = [79, 4];
    const r = read(keysSource(keys(notes)), TUNE, 100);
    expect(r.notes[4].verdict).toBe('missed');
    expect(r.accuracy).toBeLessThan(1);
  });

  it('reads both hands and the touch of each key', () => {
    const score = scoreOf(def("!f C4q D4 E4 F4 | !p G4 F4 E4 D4 | C4q' E4' G4' E4' | C4w", 'C3w | G3 | C3 | C3'));
    const r = read(
      keysSource(
        keys([
          ...NOTES.map((m, i): [number, number, number, number] => [m, i, i >= 8 && i < 12 ? 0.3 : 0.9, i < 4 ? 0.8 : 0.4]),
          [48, 0, 4, 0.5],
          [55, 4, 4, 0.5],
          [48, 8, 4, 0.5],
          [48, 12, 4, 0.5],
        ]),
      ),
      score,
      100,
    );
    expect(r.accuracy).toBe(1);
    expect(r.touch.dynamics).toMatchObject({ right: 1, total: 1 });
    expect(r.touch.staccato).toMatchObject({ right: 4, total: 4 });
  });
});

describe('what to work on', () => {
  it('names the bar, the key played and the note asked for', () => {
    const notes = plain();
    notes[5] = [64, 5];
    const r = read(keysSource(keys(notes)), TUNE, 100);
    const a = adviceFor(TUNE, r, 100, 'exercise')!;
    expect(a.text).toContain('Bar 2: you played E where the music has F.');
    expect(a.bars).toEqual([1, 2]);
    // One slip needn't be mended after a good run; two in a bar are.
    expect(a.mend).toBe(false);
    notes[6] = [65, 6];
    expect(adviceFor(TUNE, read(keysSource(keys(notes)), TUNE, 100), 100, 'exercise')!.mend).toBe(true);
    expect(barsOf(TUNE, r).map((b) => b.slips)).toEqual([0, 1, 0, 0]);
  });

  it('sees one key that keeps going wrong', () => {
    const notes = plain().filter(([m]) => m !== 64);
    const r = read(keysSource(keys(notes)), TUNE, 100);
    expect(adviceFor(TUNE, r, 100, 'exercise')!.text).toMatch(/right hand’s E went wrong 4 times, in bars 1, 2 and 3/);
  });

  it('points at the place the music broke off', () => {
    const r = read(keysSource(keys(plain().map(([m, at]) => [m, at + (at >= 8 ? 4 : 0)]))), TUNE, 100);
    const a = adviceFor(TUNE, r, 100, 'exercise')!;
    expect(a.text).toContain('broke off at bar 3');
    expect(a.bars).toEqual([2, 3]);
    expect(runOf(r, 100, 'exercise').good).toBe(false);
  });

  it('counts the places the music broke off', () => {
    const r = read(keysSource(keys(plain().map(([m, at]) => [m, at + (at >= 12 ? 8 : at >= 8 ? 4 : 0)]))), TUNE, 100);
    expect(adviceFor(TUNE, r, 100, 'exercise')!.text).toMatch(/broke off 2 times\. Begin with bar 3/);
    expect(adviceFor(TUNE, r, 100, 'exercise', true)!.text).toMatch(/broke off 2 times\. Keep the beat going/);
  });

  it('puts a length misread all through before slips', () => {
    const halves = scoreOf(def('C4q D4 E4h | F4q E4 D4h | E4q F4 G4h | C4w'));
    const midis = [60, 62, 64, 65, 64, 62, 64, 65, 67, 60];
    const r = read(keysSource(keys(midis.map((m, i) => [m, i]))), halves, 100);
    expect(r.accuracy).toBe(1);
    expect(runOf(r, 100, 'piece').good).toBe(false);
    expect(needsOf(halves, r, 100, 'piece')[1]).toEqual({ text: 'Half notes too short', need: 'as long as written', met: false });
    const a = adviceFor(halves, r, 100, 'piece')!;
    expect(a.text).toBe('You went on too soon after the half notes. Each lasts 2 beats: clap the rhythm as you count aloud, then play it.');
    expect(a.bars).toEqual([1, 2]);
    midis[4] = 62;
    const slip = read(keysSource(keys(midis.map((m, i) => [m, i]))), halves, 100);
    expect(adviceFor(halves, slip, 100, 'piece')!.text).toMatch(/after the half notes/);
  });

  it('counts the notes that came early or late, and allows for one', () => {
    const late = (...ids: number[]) => read(keysSource(keys(plain().map(([m, at]) => [m, at + 0.45 * ids.filter((i) => at >= i).length]))), TUNE, 100);
    const one = late(6);
    expect(needsOf(TUNE, one, 100, 'exercise')[1]).toEqual({ text: '1 note early or late', need: 'one at most', met: true });
    expect(runOf(one, 100, 'exercise').good).toBe(true);
    expect(adviceFor(TUNE, one, 100, 'exercise')).toEqual({
      text: 'Bar 2: the E came late. Clap it as you count aloud, then play it slowly until it’s right three times running.',
      bars: [2, 2],
      mend: false,
    });
    const three = late(3, 5, 6);
    expect(runOf(three, 100, 'exercise').good).toBe(false);
    expect(needsOf(TUNE, three, 100, 'exercise')[1]).toMatchObject({ text: '3 notes early or late', met: false });
    expect(adviceFor(TUNE, three, 100, 'exercise', true)!.text).toBe('Bar 2: 2 notes came early or late.');
    expect(runOf(three, 100, 'sight').good).toBe(true);
  });

  it('asks for the tempo once the notes are right', () => {
    const r = read(keysSource(keys(plain().map(([m, at]) => [m, at * 1.5]))), TUNE, 100);
    expect(adviceFor(TUNE, r, 100, 'exercise')!.text).toContain('right at 67 beats a minute');
  });

  it('only says what went wrong in music that is played once', () => {
    const notes = plain();
    notes[5] = [64, 5];
    const slip = read(keysSource(keys(notes)), TUNE, 100);
    expect(adviceFor(TUNE, slip, 100, 'exercise', true)!.text).toBe('Bar 2: you played E where the music has F.');
    expect(adviceFor(TUNE, read(keysSource(keys(plain())), TUNE, 100), 100, 'exercise', true)).toBeNull();
  });

  it('doesn’t judge a take it could hardly hear', () => {
    const r = read(keysSource(keys([[60, 0]])), TUNE, 100);
    expect(adviceFor(TUNE, r, 100, 'exercise')!.text).toContain('heard only a few');
  });
});

describe('the cursor of a take', () => {
  it('follows the player, and waits where they stopped', () => {
    const r = read(keysSource(keys(plain().map(([m, at]) => [m, at + (at >= 8 ? 4 : 0)]))), TUNE, 100);
    expect(beatAt(r, TUNE, 0.2)).toBeNull();
    expect(beatAt(r, TUNE, 0.5 + 0.6 * 2.5)).toBeCloseTo(2.5, 1);
    // Bar 3 comes four beats late.
    expect(beatAt(r, TUNE, 0.5 + 0.6 * 11)).toBeCloseTo(8, 1);
    expect(beatAt(r, TUNE, 0.5 + 0.6 * 13)).toBeCloseTo(9, 1);
  });
});
