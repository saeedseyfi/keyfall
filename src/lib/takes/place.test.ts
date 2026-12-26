import { describe, expect, it } from 'vitest';
import { PATH } from '../../content/path';
import { songById } from '../../content/songs';
import { scoreOf } from '../music/parse';
import { chordsOf } from './follow';
import { Place } from './place';

const chords = chordsOf(scoreOf(songById('twinkle')!));
const keys = (from: number, to: number) => chords.slice(from, to).flatMap((c) => c.notes.map((n) => n.midi));
const after = (...heard: number[]) => {
  const p = new Place(chords);
  heard.forEach((m, i) => p.hear(m, i * 400));
  return p.beat;
};

describe('the place in the music', () => {
  it('starts at the beginning and follows every piece to its end', () => {
    expect(new Place(chords).beat).toBe(0);
    for (const id of PATH.flatMap((u) => u.pieces)) {
      const all = chordsOf(scoreOf(songById(id)!));
      const p = new Place(all);
      for (const c of all) {
        c.notes.forEach((n, k) => p.hear(n.midi, c.beat * 500 + k * 15));
        // To the chord or the one beside it, which can hold the same key.
        const i = all.indexOf(c);
        expect([all[i - 1]?.beat, c.beat, all[i + 1]?.beat], `${id} at ${c.beat}`).toContain(p.beat);
      }
    }
  });

  it('gets over notes left out and wrong ones', () => {
    expect(after(...keys(0, 5), ...keys(6, 9))).toBe(chords[8].beat);
    expect(after(...keys(0, 5), 70, 73, ...keys(5, 8))).toBe(chords[7].beat);
  });

  it('finds the player again after going back', () => {
    // Back from the third line to the second: a few notes on, it knows.
    expect(after(...keys(0, 20), ...keys(7, 14))).toBe(chords[13].beat);
  });

  it('stays put through noise', () => {
    expect(after(...keys(0, 6), 41, 97, 41, 97, 41, 97, 41)).toBe(chords[5].beat);
  });

  it('tells the end from the same notes before it', () => {
    for (const id of PATH.flatMap((u) => u.pieces)) {
      const all = chordsOf(scoreOf(songById(id)!));
      const p = new Place(all);
      const ends = all.map((c) => {
        c.notes.forEach((n, k) => p.hear(n.midi, c.beat * 500 + k * 15));
        return p.ended;
      });
      expect(ends.at(-1), id).toBe(true);
      expect(ends.indexOf(true), id).toBeGreaterThanOrEqual(all.length - 2);
    }
  });
});
