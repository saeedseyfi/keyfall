import { describe, expect, it } from 'vitest';
import { TICK_HZ, withoutTicks } from './ticks';

/** A tone's level after the ticks are cut, over its level before, in dB. */
function kept(hz: number, rate: number): number {
  const x = Float32Array.from({ length: rate / 2 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate));
  const power = (y: Float32Array) => y.subarray(y.length / 2).reduce((sum, v) => sum + v * v, 0);
  return 10 * Math.log10(power(withoutTicks(x, rate)) / power(x));
}

describe('cutting the ticks', () => {
  it.each([22050, 24000, 44100, 48000])('takes them out and leaves the piano’s partials at %i Hz', (rate) => {
    expect(kept(TICK_HZ.plain, rate)).toBeLessThan(-35);
    expect(kept(TICK_HZ.accent, rate)).toBeLessThan(-35);
    for (const hz of [65, 440, 2093]) expect(Math.abs(kept(hz, rate))).toBeLessThan(0.1);
    for (const hz of [4186, 5500]) expect(kept(hz, rate)).toBeGreaterThan(-0.5);
  });

  it('reads 16-bit samples as fractions of full scale', () => {
    const y = withoutTicks(new Int16Array(4000).fill(16384), 24000);
    expect(y[3999]).toBeCloseTo(0.5, 3);
  });
});
