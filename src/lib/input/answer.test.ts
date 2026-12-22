import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOMENT_MS, onAnswer } from './answer';
import { input } from './hub';

const B = 71;
const G = 67;

describe('onAnswer', () => {
  let told: string[] = [];
  let off = () => {};
  /** The microphone hears a key: `strong` beside the others of its press, `sure` enough to be a wrong note. */
  const heard = (midi: number, time: number, strong = true, sure = strong) => input.noteOn(midi, 0.7, 'mic', time, { strong, sure });
  beforeEach(() => {
    vi.useFakeTimers();
    told = [];
    off = onAnswer((midi) => midi === B, (e, right) => told.push(`${e.midi} ${right ? 'right' : 'wrong'}`));
  });
  afterEach(() => {
    off();
    vi.useRealTimers();
  });

  it('takes the key asked for at once', () => {
    heard(B, 0);
    expect(told).toEqual([`${B} right`]);
  });

  it('does not take the partial of another key for it, but names the key played', () => {
    heard(B, 0, false);
    heard(G, 5);
    vi.advanceTimersByTime(MOMENT_MS);
    expect(told).toEqual([`${G} wrong`]);
  });

  it('takes a right key whose partial was heard first', () => {
    heard(G, 0);
    vi.advanceTimersByTime(30);
    heard(B, 30);
    vi.advanceTimersByTime(MOMENT_MS);
    expect(told).toEqual([`${B} right`]);
  });

  it('takes what follows a right key within its moment for its partials', () => {
    heard(B, 0);
    heard(G, 30);
    vi.advanceTimersByTime(MOMENT_MS);
    heard(G, 400);
    vi.advanceTimersByTime(MOMENT_MS);
    expect(told).toEqual([`${B} right`, `${G} wrong`]);
  });

  it('leaves out a key the microphone is not sure of', () => {
    heard(G, 0, true, false);
    vi.advanceTimersByTime(MOMENT_MS);
    expect(told).toEqual([]);
  });

  it('believes a MIDI keyboard', () => {
    input.noteOn(G, 0.5, 'midi', 0);
    input.noteOn(B, 0.5, 'midi', 10);
    expect(told).toEqual([`${G} wrong`, `${B} right`]);
  });
});
