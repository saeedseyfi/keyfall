import { describe, expect, it } from 'vitest';
import { Remote } from './remote';

const key = (time: number, more: object = {}) => ({ on: true, source: 'mic' as const, clear: true, time, ...more });

/** When the remote goes on, asked every 50 ms, after these presses on a screen opened at 0. */
function goes(presses: ReturnType<typeof key>[], until = 8000): number[] {
  const remote = new Remote(0);
  const left = [...presses];
  const out: number[] = [];
  for (let t = 0; t <= until; t += 50) {
    while (left.length && left[0].time <= t) remote.hear(left.shift()!);
    if (remote.pressed(t)) out.push(t);
  }
  return out;
}

describe('a key to go on', () => {
  it('goes on once with a key pressed on its own', () => {
    expect(goes([key(2000)])).toEqual([2500]);
    expect(goes([key(2000), key(5000)])).toEqual([2500, 5500]);
  });

  it('takes a chord, or a key with its partials, for one press', () => {
    expect(goes([key(2000), key(2030), key(2110)])).toEqual([2500]);
  });

  it('leaves playing alone', () => {
    // A tune, the last notes of a piece as the screen opens, and one key tried after another.
    expect(goes([key(2000), key(2400), key(2800), key(3200)])).toEqual([]);
    expect(goes([key(100), key(600), key(1100)])).toEqual([]);
    expect(goes([key(650)])).toEqual([]);
  });

  it('needs a clear key from the microphone, and any from a MIDI keyboard', () => {
    expect(goes([key(2000, { clear: false })])).toEqual([]);
    expect(goes([key(2000, { source: 'midi', clear: undefined })])).toEqual([2500]);
    expect(goes([key(2000, { on: false })])).toEqual([]);
  });

  it('tells when the player is playing', () => {
    const remote = new Remote(0);
    expect(remote.busy(0)).toBe(false);
    for (const t of [2000, 2400, 2800]) remote.hear(key(t));
    expect(remote.busy(2900)).toBe(true);
    expect(remote.busy(4200)).toBe(true);
    expect(remote.busy(4400)).toBe(false);
  });
});
