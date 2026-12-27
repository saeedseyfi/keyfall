import { describe, expect, it } from 'vitest';
import { PATH } from '../../content/path';
import { songById } from '../../content/songs';
import { scoreOf } from '../music/parse';
import type { Score } from '../music/score';
import { chordsOf } from './follow';
import { Paced } from './paced';

const MS = 1000;
const right = (id: string): Score => scoreOf({ ...songById(id)!, id: `${id}-right`, lh: undefined });

/** A right hand played with a voice over it, which covers one key in eight and makes one of its own every other beat: [midi, time]. */
function played(score: Score, seed = 1, ms = MS): [number, number][] {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const chords = chordsOf(score);
  const all = [...new Set(score.notes.map((n) => n.midi))];
  const keys = chords.flatMap((c) => c.notes.map((n): [number, number] => [n.midi, c.beat * ms + 60 * random()])).filter(() => random() > 0.12);
  // It counts on after the last note.
  for (let b = 0; b < score.length + 2; b++) if (random() < 0.5) keys.push([all[Math.floor(random() * all.length)], (b + 0.1 * random()) * ms]);
  return keys.sort((a, b) => a[1] - b[1]);
}

/** Follows it, and tells where the player was taken to be at each half beat, and since when at the end. */
function follow(score: Score, keys: [number, number][], until = (score.length + 3) * MS) {
  const p = new Paced(chordsOf(score), score.length, MS, 0);
  const left = [...keys];
  const beats: number[] = [];
  let end: number | null = null;
  for (let t = 0; t <= until; t += MS / 2) {
    while (left.length && left[0][1] <= t) p.hear(...left.shift()!);
    p.pass(t);
    beats.push(p.beat);
    end = p.ended(t) ? t - p.ended(t) : null;
  }
  return { beats, end };
}

const TWINKLE = right('twinkle');

describe('the place in the music under a voice', () => {
  it('keeps with the player through every piece, to its end', () => {
    for (const id of PATH.flatMap((u) => u.pieces)) {
      const score = right(id);
      const { beats, end } = follow(score, played(score));
      const last = chordsOf(score).at(-1)!.beat;
      // Within a bar or so: to the line.
      const off = beats.slice(0, 2 * last).filter((b, i) => Math.abs(b - i / 2) > 5);
      expect(off.length / (2 * last), id).toBeLessThan(0.05);
      expect(Math.abs(end! / MS - last), `the end of ${id}`).toBeLessThan(4);
    }
  });

  it('keeps with a player slower than the clicks', () => {
    const { beats, end } = follow(TWINKLE, played(TWINKLE, 3, 1.25 * MS), 1.25 * TWINKLE.length * MS);
    expect(Math.abs(beats[60] - 30 / 1.25)).toBeLessThan(3);
    expect(end! / MS).toBeGreaterThan(1.25 * (chordsOf(TWINKLE).at(-1)!.beat - 2));
  });

  it('waits where the player stops, and before they begin', () => {
    const keys = played(TWINKLE);
    const stop = 16 * MS;
    const { beats } = follow(TWINKLE, [...keys.filter(([, t]) => t < stop), ...keys.filter(([, t]) => t >= stop).map(([m, t]): [number, number] => [m, t + 4 * MS])]);
    expect(beats[2 * 19]).toBeLessThan(20);
    expect(Math.abs(beats[2 * 30] - 26)).toBeLessThan(3);
    expect(follow(TWINKLE, [], 8 * MS)).toEqual({ beats: Array(17).fill(0), end: null });
  });

  it('finds the player again after going back two bars', () => {
    // From the end of the second line to its beginning.
    for (const seed of [1, 2, 3, 4, 5]) {
      const keys = played(TWINKLE, seed);
      const { beats } = follow(TWINKLE, [...keys.filter(([, t]) => t < 16 * MS), ...keys.filter(([, t]) => t >= 8 * MS).map(([m, t]): [number, number] => [m, t + 8 * MS])]);
      expect(Math.abs(beats[2 * 30] - 22), `played ${seed}`).toBeLessThan(3);
    }
  });
});
