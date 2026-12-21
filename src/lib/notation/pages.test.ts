import { describe, expect, it } from 'vitest';
import { scoreOf } from '../music/parse';
import { sliceScore, systemsOf } from './pages';

const score = scoreOf({
  id: 't',
  title: 'T',
  composer: 'T',
  level: 1,
  bpm: 60,
  time: [4, 4],
  rh: 'C4q D4 E4 F4 | G4w~ | G4h E4h | C4w',
  lh: 'C3w | G2w | C3w | C3w',
});

describe('pages', () => {
  it('breaks a piece into systems of whole bars', () => {
    expect(systemsOf(score, 50, 20, 50 + 8 * 20 + 10, 10)).toEqual([
      { from: 0, to: 8 },
      { from: 8, to: 16 },
    ]);
    // A bar wider than the page still gets a system.
    expect(systemsOf(score, 50, 100, 300, 10)).toHaveLength(4);
  });

  it('slices bars into a score of their own, keeping the notes’ ids', () => {
    const { score: part, ids } = sliceScore(score, 8, 16);
    expect(part.length).toBe(8);
    expect(part.measures.map((m) => [m.number, m.start])).toEqual([
      [3, 0],
      [4, 4],
    ]);
    expect(part.notes.map((n) => [n.midi, n.start, n.dur])).toEqual([
      [48, 0, 4],
      [67, 0, 2],
      [64, 2, 2],
      [48, 4, 4],
      [60, 4, 4],
    ]);
    expect(ids.map((id) => score.notes[id].midi)).toEqual([48, 67, 64, 48, 60]);
    expect(part.notes.map((n) => n.id)).toEqual([0, 1, 2, 3, 4]);
  });
});
