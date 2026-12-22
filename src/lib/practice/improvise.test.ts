import { describe, expect, it } from 'vitest';
import { heardByMic, judgeImprovisation } from './improvise';

const C_POSITION = new Set([0, 2, 4, 5, 7]);
const w = { start: 1000, msPerBeat: 500, bars: 2, beatsPerBar: 4, allowed: C_POSITION };

describe('judgeImprovisation', () => {
  it('counts the bars played in and the notes in the position', () => {
    const r = judgeImprovisation(
      [
        { midi: 64, time: 900 },
        { midi: 66, time: 1500 },
        { midi: 67, time: 3100 },
        { midi: 60, time: 6000 },
      ],
      w,
    );
    expect(r).toMatchObject({ bars: 2, total: 2, inPosition: 2, notes: 3, home: null });
    expect(r.share).toBeCloseTo(2 / 3);
  });

  it('asks an answer to end on the home note', () => {
    const notes = [
      { midi: 64, time: 1000 },
      { midi: 62, time: 3000 },
    ];
    expect(judgeImprovisation(notes, { ...w, home: 2 })).toMatchObject({ home: true, share: 1 });
    expect(judgeImprovisation(notes, { ...w, home: 0 })).toMatchObject({ home: false, share: 0.6 });
  });

  it('gives nothing for silence', () => {
    expect(judgeImprovisation([], w)).toMatchObject({ bars: 0, notes: 0, share: 0 });
  });
});

describe('heardByMic', () => {
  const G = [67, 69, 71, 72, 74];
  it('takes the keys of the position, and others near it when sure', () => {
    expect(G.every((m) => heardByMic(G, m, false))).toBe(true);
    expect(heardByMic(G, 70, false)).toBe(false);
    expect(heardByMic(G, 70, true)).toBe(true);
  });

  it('leaves out the app’s chord above the position and what it suggests below', () => {
    for (const midi of [79, 83, 86, 91, 55]) expect(heardByMic(G, midi, true)).toBe(false);
  });
});
