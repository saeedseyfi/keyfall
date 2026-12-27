import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../content/course';
import { inSolfege } from '../../content/solfege';
import { keysFor, onChoice } from './choice';
import { input } from './hub';

describe('answers by key', () => {
  it('takes the key an answer names', () => {
    expect(keysFor(['C', 'E', 'G'])).toEqual({ keys: [0, 4, 7], names: null });
    expect(keysFor(['A♭', 'A♯', 'G♭'])).toEqual({ keys: [8, 10, 6], names: null });
    expect(keysFor(['A minor', 'E minor', 'D minor'])).toEqual({ keys: [9, 4, 2], names: null });
    expect(keysFor(['La♭', 'La♯', 'Sol♭'])).toEqual({ keys: [8, 10, 6], names: null });
    expect(keysFor(['Do major', 'Si', 'Fa'])).toEqual({ keys: [0, 11, 5], names: null });
    // There is no key called H.
    expect(keysFor(['A', 'H', 'F'])).toEqual({ keys: [9, null, 5], names: null });
  });

  it('takes C, D, E and F in turn where they name none, or the same one twice', () => {
    expect(keysFor(['Two', 'Three'])).toEqual({ keys: [0, 2], names: ['C', 'D'] });
    expect(keysFor(['A step up', 'A skip up']).keys).toEqual([0, 2]);
    expect(keysFor(['A♯', 'B♭']).keys).toEqual([0, 2]);
  });

  it('can give the right answer to every question in the course', () => {
    for (const l of LESSONS)
      for (const s of l.steps)
        if (s.kind === 'quiz') {
          const { keys } = keysFor(s.options);
          expect(keys[s.answer], s.question).not.toBeNull();
          // In Do Re Mi the same key answers it.
          expect(keysFor(s.options.map(inSolfege)).keys[s.answer], s.question).toBe(keys[s.answer]);
        }
  });
});

describe('a key pressed for an answer', () => {
  const listen = (options: string[], since = 0) => {
    const chosen: number[] = [];
    const off = onChoice(keysFor(options).keys, (k) => chosen.push(k), () => since);
    return { chosen, off };
  };
  const hear = (midi: number, time: number, clear = true) => input.noteOn(midi, 0.7, 'mic', time, { strong: true, clear });
  /** What was heard is known to be the piano's a moment later. */
  const known = (midi: number, time: number) => input.press({ midi, source: 'mic', time });

  it('counts in any octave, from MIDI at once', () => {
    const { chosen, off } = listen(['Higher', 'Lower']);
    input.noteOn(38, 0.5, 'midi', 10);
    input.noteOn(84, 0.5, 'midi', 500);
    input.noteOn(64, 0.5, 'midi', 900);
    off();
    expect(chosen).toEqual([1, 0]);
  });

  it('is the lowest of those heard together', () => {
    const { chosen, off } = listen(['C', 'E', 'G']);
    // E, heard with its third partial first.
    hear(71, 1000);
    hear(52, 1030);
    known(71, 1000);
    known(52, 1030);
    // B holds no answer, though its partials might.
    hear(47, 2000);
    hear(67, 2010);
    known(47, 2000);
    known(67, 2010);
    // Two keys, one after the other.
    hear(60, 3000);
    hear(55, 3200);
    known(60, 3000);
    known(55, 3200);
    off();
    expect(chosen).toEqual([1, 0, 2]);
  });

  it('must be the piano’s, and after the question has sounded', () => {
    const { chosen, off } = listen(['Two', 'Three'], 3000);
    hear(60, 2000);
    known(60, 2000);
    // Somebody says something: clear, but never known to be a key. One that isn't, with it.
    hear(48, 4000);
    hear(62, 4020);
    known(62, 4020);
    expect(chosen).toEqual([]);
    hear(62, 5000);
    off();
    known(62, 5000);
    expect(chosen).toEqual([]);
  });
});
