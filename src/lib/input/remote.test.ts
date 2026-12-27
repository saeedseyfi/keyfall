import { describe, expect, it } from 'vitest';
import { Remote } from './remote';

/** How long the microphone takes to know a key from a voice. */
const KNOWN_MS = 210;
const key = (time: number, more: object = {}) => ({ on: true, source: 'mic' as const, clear: true, voice: false, time, ...more });
const voice = (time: number) => key(time, { voice: true });

/** When the remote goes on, asked every 50 ms, after these presses on a screen opened at 0. */
function goes(presses: ReturnType<typeof key>[], until = 8000): number[] {
  const remote = new Remote(0);
  const heard = [...presses];
  const known = presses.filter((k) => k.on && !k.voice && (k.clear || k.source !== 'mic'));
  const out: number[] = [];
  for (let t = 0; t <= until; t += 50) {
    while (heard.length && heard[0].time <= t) remote.hear(heard.shift()!);
    while (known.length && known[0].time + KNOWN_MS <= t) remote.press(known.shift()!);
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

  it('takes no voice for a key, nor a key in the middle of talk', () => {
    expect(goes([voice(2000), voice(5000)])).toEqual([]);
    expect(goes([voice(2000), key(2600), voice(5000), key(6500)])).toEqual([7000]);
    expect(goes([key(2000), voice(2300)])).toEqual([]);
  });

  it('shows a press once it is known to be one', () => {
    const remote = new Remote(0);
    remote.hear(key(2000));
    expect(remote.passed(2200)).toBe(0);
    remote.press(key(2000));
    expect(remote.passed(2250)).toBe(0.5);
  });

  it('tells when the player is playing, not when somebody talks', () => {
    const remote = new Remote(0);
    expect(remote.busy(0)).toBe(false);
    for (const t of [2000, 2400, 2800]) remote.hear(key(t));
    expect(remote.busy(2900)).toBe(false);
    for (const t of [2000, 2400, 2800]) remote.press(key(t));
    expect(remote.busy(2900)).toBe(true);
    expect(remote.busy(4200)).toBe(true);
    expect(remote.busy(4400)).toBe(false);
  });
});
