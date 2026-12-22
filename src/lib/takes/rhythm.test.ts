import { describe, expect, it } from 'vitest';
import { beatOf, judgeRhythm, type Step } from './rhythm';

/** Steps written as [beats, beats played], at `beat` seconds a beat; `rest` ones end in a rest. */
const steps = (lengths: [number, number][], beat = 0.6, rest: number[] = []): Step[] => {
  let at = 0;
  return lengths.map(([beats, took], i) => ({ from: at, to: (at += beats), seconds: took * beat, written: rest.includes(i) ? 'rest' : 'note' }));
};
const right = (...beats: number[]) => beats.map((b): [number, number] => [b, b]);
const judge = (s: Step[], asked = 0.6, closing?: number) => judgeRhythm(s, beatOf(s, asked)!, closing);

const TUNE = [1, 1, 2, 1, 1, 2, 0.5, 0.5, 0.5, 0.5, 1, 1, 2, 1, 1];

describe('the rhythm of a take', () => {
  it('is right at any tempo, and as the tempo drifts', () => {
    expect(judge(steps(right(...TUNE), 0.9))).toEqual({ right: 15, total: 15, off: [] });
    const slowing = steps(right(...TUNE)).map((s, i) => ({ ...s, seconds: s.seconds * (1 + 0.02 * i) }));
    expect(judge(slowing).off).toEqual([]);
  });

  it('leaves room for uneven hands', () => {
    const uneven = steps(right(...TUNE)).map((s, i) => ({ ...s, seconds: s.seconds + (i % 2 ? 0.09 : -0.09) }));
    expect(judge(uneven).off).toEqual([]);
  });

  it('finds a note that came late', () => {
    const late = right(...TUNE);
    late[4][1] = 1.6;
    const r = judge(steps(late));
    expect(r).toMatchObject({ right: 14, total: 15 });
    expect(r.off).toHaveLength(1);
    expect(r.off[0]).toMatchObject({ from: 5, to: 6 });
    expect(r.off[0].took).toBeGreaterThan(1.4);
    expect(r.misread).toBeUndefined();
  });

  it('names the length that is misread', () => {
    const played = (as: Record<number, number>) => judge(steps(TUNE.map((b): [number, number] => [b, as[b] ?? b])));
    expect(played({ 2: 1 }).misread).toEqual({ beats: 2, written: 'note', long: false, at: 2 });
    expect(played({ 0.5: 1 }).misread).toEqual({ beats: 0.5, written: 'note', long: true, at: 8 });
    // Most of the piece is in quarter notes, so at twice the speed they would set the tempo.
    expect(played({ 1: 0.5 }).misread).toEqual({ beats: 1, written: 'note', long: false, at: 0 });
    const dotted = [1.5, 0.5, 1, 1, 1.5, 0.5, 2].map((b): [number, number] => [b, b === 1.5 || b === 0.5 ? 1 : b]);
    expect(judge(steps(dotted)).misread).toMatchObject({ beats: 1.5, long: false });
  });

  it('tells a rest skipped from a note cut short', () => {
    const r = judge(steps([[1, 1], [2, 1], [1, 1], [2, 1], [1, 1], [2, 2], [1, 1]], 0.6, [1, 3]));
    expect(r.misread).toEqual({ beats: 2, written: 'rest', long: false, at: 1 });
  });

  it('lets the last bar slow down, but not a length misread before it too', () => {
    const slower = right(...TUNE);
    slower[13][1] = 1.5;
    slower[14][1] = 1.8;
    expect(judge(steps(slower), 0.6, 14).off).toEqual([]);
    expect(judge(steps(slower), 0.6).off).toHaveLength(2);
    const eighths: [number, number][] = [...right(1, 1, 1, 1, 1.5), [0.5, 1], ...right(2, 1.5), [0.5, 1], ...right(1)];
    expect(judge(steps(eighths), 0.6, 9).misread).toMatchObject({ beats: 0.5, long: true });
  });

  it('counts a step by its best try', () => {
    const first = steps([[1, 1], [1, 2], [1, 1], [1, 1]]);
    const again = steps(right(1, 1, 1, 1));
    expect(judge([...first, ...again])).toMatchObject({ right: 4, total: 4 });
  });

  it('keeps out of what is too short to have a rhythm', () => {
    expect(beatOf(steps(right(1, 1)), 0.6)).toBeNull();
  });
});
