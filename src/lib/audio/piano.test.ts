import { describe, expect, it } from 'vitest';
import { DYNAMIC_LEVEL } from '../music/score';
import { dbOf, keyOf, layerOf, RENDER_RATE, renderPianoTone, sampleVoice } from './piano';
import { LAYERS, SAMPLES, SAMPLE_KEYS } from './samples';

const freq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const FILES = Object.keys(import.meta.glob('../../../public/piano/*.mp3'));

/** The pitch in cents from equal temperament where the tone best matches itself a period later, as tuners read it. */
function centsOf(s: Float32Array, at: number, m: number, rate: number): number {
  const P = rate / freq(m);
  const cycles = Math.max(1, Math.round(300 / P));
  const w = 2048;
  const d = (tau: number) => {
    let sum = 0;
    for (let i = 0; i < w; i++) sum += (s[at + i] - s[at + i + tau]) ** 2;
    return sum;
  };
  let best = Infinity;
  let tau = 0;
  for (let t = Math.floor((cycles * P) / 1.03); t <= Math.ceil(cycles * P * 1.03); t++) {
    const v = d(t);
    if (v < best) [best, tau] = [v, t];
  }
  const a = d(tau - 1);
  const c = d(tau + 1);
  const period = (tau + (a - c) / (2 * (a - 2 * best + c))) / cycles;
  return 1200 * Math.log2(rate / period / freq(m));
}

describe('piano', () => {
  it('synthesises tones that measure in tune', () => {
    for (const m of [36, 48, 60, 64, 69, 72, 84]) {
      const tone = renderPianoTone(m);
      for (const t of [0.1, 0.5, 1]) expect(Math.abs(centsOf(tone, Math.round(t * RENDER_RATE), m, RENDER_RATE)), `MIDI ${m} at ${t} s`).toBeLessThan(1);
    }
  });

  it('plays every key from a recording at most a semitone and a half away, below A0 three', () => {
    for (let m = 21; m <= 108; m++) {
      const key = keyOf(m);
      expect(SAMPLE_KEYS).toContain(key);
      expect(Math.abs(m - key), `MIDI ${m}`).toBeLessThanOrEqual(m < 24 ? 3 : 1);
    }
  });

  it('has each recorded key at each dynamic, with its file', () => {
    for (const key of SAMPLE_KEYS) {
      for (const layer of LAYERS) {
        const name = `${layer.name}-${key}`;
        expect(SAMPLES[name], name).toBeDefined();
        // Two recordings at the top sound a semitone below their names, so the bound is a semitone.
        expect(Math.abs(SAMPLES[name].cents), name).toBeLessThan(100);
        expect(SAMPLES[name].gain, name).toBeGreaterThan(0);
        expect(FILES, name).toContain(`../../../public/piano/${name}.mp3`);
      }
    }
    expect(Object.keys(SAMPLES)).toHaveLength(SAMPLE_KEYS.length * LAYERS.length);
    expect(FILES).toHaveLength(SAMPLE_KEYS.length * LAYERS.length);
  });

  it('plays the written dynamics at their recorded dynamics', () => {
    expect(layerOf(DYNAMIC_LEVEL.pp).name).toBe('pp');
    expect(layerOf(DYNAMIC_LEVEL.mp).name).toBe('mf');
    expect(layerOf(DYNAMIC_LEVEL.mf).name).toBe('mf');
    expect(layerOf(DYNAMIC_LEVEL.ff).name).toBe('ff');
    // The computer keys play at 0.75.
    expect(layerOf(0.75).name).toBe('mf');
  });

  it('gets louder with velocity, without a jump between dynamics', () => {
    for (const l of LAYERS) expect(dbOf(l.velocity)).toBeCloseTo(l.db, 6);
    let last = -Infinity;
    for (let v = 0.05; v <= 1; v += 0.01) {
      const db = dbOf(v);
      expect(db).toBeGreaterThan(last);
      if (last > -Infinity) expect(db - last).toBeLessThan(0.5);
      last = db;
    }
  });

  it('tunes and levels each recording as the table says', () => {
    for (const l of LAYERS) {
      const v = sampleVoice(60, l.velocity, l);
      expect(v.name).toBe(`${l.name}-60`);
      expect(v.ratio).toBeCloseTo(Math.pow(2, SAMPLES[v.name].cents / 1200), 9);
      expect(v.gain).toBeCloseTo(SAMPLES[v.name].gain, 9);
    }
    // A semitone above a recorded key plays it a semitone higher.
    expect(sampleVoice(61, 0.66).ratio / sampleVoice(60, 0.66).ratio).toBeCloseTo(Math.pow(2, 1 / 12), 9);
  });
});
