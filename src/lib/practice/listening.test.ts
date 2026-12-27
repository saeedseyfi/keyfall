import { describe, expect, it } from 'vitest';
import { buildScore } from '../music/parse';
import type { SongDef } from '../music/score';
import { MIC_DELAY_MS, micAccepts, micExpected, type MicExpected } from './listening';
import { PracticeSession, type SessionConfig } from './session';

const def: SongDef = {
  id: 'test',
  title: 'Test',
  composer: 'Test',
  level: 1,
  bpm: 60,
  time: [4, 4],
  rh: 'C4q D4 E4 F4 | G4+B4h C5h',
  lh: 'C3w | G2h C3h',
};

function session(config: Partial<SessionConfig>) {
  const { score, errors } = buildScore(def);
  expect(errors).toEqual([]);
  return new PracticeSession(score, config);
}

const byPitch = (keys: number[]) => keys.slice().sort((a, b) => a - b);
const sorted = ({ keys, chord }: MicExpected): MicExpected => ({ keys: byPitch(keys), chord: byPitch(chord) });

describe('microphone rules', () => {
  it('in wait mode, listens for all the keys of the current step until the last of them is heard', () => {
    const s = session({ mode: 'wait', hands: 'both' });
    s.play(0);
    const both = { keys: [48, 60], chord: [48, 60] };
    expect(sorted(micExpected(s))).toEqual(both);
    s.noteOn(60);
    expect(sorted(micExpected(s))).toEqual(both);
    s.noteOn(48);
    expect(micExpected(s)).toEqual({ keys: [62], chord: [62] });
  });

  it('in a rest in wait mode, takes no key, and listens for the next one shortly before its time', () => {
    const { score } = buildScore({ ...def, rh: 'C4q rh. | C4w', lh: undefined });
    const s = new PracticeSession(score, { mode: 'wait' });
    s.noteOn(60, 0);
    for (let t = 0; t <= 2000; t += 10) s.update(t);
    expect(micExpected(s)).toEqual({ keys: [], chord: [] });
    expect(micAccepts(s, 60, false, 2000)).toBe(false); // the C still ringing isn't the next one
    for (let t = 2010; t <= 3500; t += 10) s.update(t);
    expect(micExpected(s)).toEqual({ keys: [60], chord: [60] });
    for (let t = 3510; t <= 3900; t += 10) s.update(t);
    expect(micAccepts(s, 60, false, 3900)).toBe(true);
  });

  it('in play mode, listens for the player’s notes due in the next beat', () => {
    const s = session({ mode: 'play', hands: 'R', countIn: false });
    s.play(0);
    for (let t = 0; t <= 800; t += 10) s.update(t);
    expect(micExpected(s)).toEqual({ keys: [62], chord: [62] });
  });

  it('in play mode, keeps a chord whole until its last key is heard', () => {
    const s = session({ mode: 'play', hands: 'both', countIn: false });
    s.play(0);
    for (let t = 0; t <= 4100; t += 10) s.update(t);
    const chord = { keys: [43, 67, 71], chord: [43, 67, 71] };
    expect(sorted(micExpected(s))).toEqual(chord);
    s.noteOn(67, 4000);
    s.noteOn(71, 4000);
    expect(sorted(micExpected(s))).toEqual(chord);
    s.noteOn(43, 4000);
    expect(micExpected(s)).toEqual({ keys: [], chord: [] });
  });

  it('in play mode, still listens for a note it may report late', () => {
    const s = session({ mode: 'play', hands: 'R', countIn: false, inputDelayMs: MIC_DELAY_MS });
    s.play(0);
    for (let t = 0; t <= 500; t += 10) s.update(t);
    expect(micExpected(s).keys).toEqual([60, 62]);
    for (let t = 510; t <= 700; t += 10) s.update(t);
    expect(micExpected(s).keys).toEqual([62]);
  });

  it('judges a key it is unsure of only when that key would be credited', () => {
    const s = session({ mode: 'wait', hands: 'R' });
    s.play(0);
    expect(micAccepts(s, 60, false, 0)).toBe(true);
    expect(micAccepts(s, 61, false, 0)).toBe(false);
    expect(micAccepts(s, 61, true, 0)).toBe(true);
  });

  it('takes a sure key far from the player’s notes for noise, not a wrong note', () => {
    const s = session({ mode: 'wait', hands: 'R' }); // the right hand plays C4 to C5
    s.play(0);
    expect(micAccepts(s, 48, true, 0)).toBe(true); // an octave below C4
    expect(micAccepts(s, 47, true, 0)).toBe(false);
    expect(micAccepts(s, 84, true, 0)).toBe(true); // an octave above C5
    expect(micAccepts(s, 38, true, 0)).toBe(false); // the D2 a key's thump passed for
    s.setConfig({ hands: 'both' }); // the left hand reaches down to G2
    expect(micAccepts(s, 38, true, 0)).toBe(true);
  });

  it('judges only the keys asked for while the player speaks over them', () => {
    const s = session({ mode: 'wait', hands: 'R' });
    s.play(0);
    expect(micAccepts(s, 61, true, 0, null)).toBe(false);
    expect(micAccepts(s, 60, false, 0, null)).toBe(true);
  });
});
