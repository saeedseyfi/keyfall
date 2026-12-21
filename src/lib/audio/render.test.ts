import { describe, expect, it } from 'vitest';
import { RENDER_RATE } from './piano';
import { renderTake } from './render';
import { wavOf } from './wav';

describe('wavOf', () => {
  it('writes a mono 16-bit WAV header and the samples', () => {
    const wav = wavOf(new Float32Array([0, 0.5, -1]), 24000);
    const v = new DataView(wav.buffer);
    const text = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4));
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect([v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true), v.getUint32(40, true)]).toEqual([1, 24000, 16, 6]);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 16384, -32767]);
  });
});

describe('renderTake', () => {
  it('plays each note in its place, damped once the key comes up, below full scale', () => {
    const r = RENDER_RATE;
    const out = renderTake([
      { midi: 60, velocity: 0.8, at: 0, end: 400 },
      { midi: 64, velocity: 0.8, at: 1000, end: 1400 },
    ]);
    expect(out.length).toBe(Math.ceil(2.9 * r));
    const rms = (from: number, to: number) => {
      let sum = 0;
      for (let i = Math.round(from * r); i < Math.round(to * r); i++) sum += out[i] ** 2;
      return Math.sqrt(sum / ((to - from) * r));
    };
    expect(rms(0.1, 0.2)).toBeGreaterThan(0.01);
    expect(rms(0.8, 0.9)).toBeLessThan(rms(0.1, 0.2) / 20);
    expect(rms(1.1, 1.2)).toBeGreaterThan(0.01);
    let peak = 0;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(0.9);
  });
});
