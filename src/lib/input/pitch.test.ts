import { describe, expect, it } from 'vitest';
import { renderPianoTone } from '../audio/piano';
import { TICK_HZ, withoutTicks } from '../audio/ticks';
import { PitchDetector } from './pitch';

const RATE = 44100;
const FFT = 8192;
const HOP = 735; // 60 frames a second

const toneCache = new Map<number, Float32Array>();
function tone(midi: number): Float32Array {
  let t = toneCache.get(midi);
  if (!t) {
    t = renderPianoTone(midi, RATE);
    toneCache.set(midi, t);
  }
  return t;
}

/** Mixes notes [midi, startSeconds, gain] over a little room noise, or over none at all. */
function mix(seconds: number, notes: [number, number, number?][], noise = 0.002): Float32Array {
  const out = new Float32Array(Math.floor(seconds * RATE));
  let seed = 7;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647;
    out[i] = ((seed / 2147483647) * 2 - 1) * noise;
  }
  for (const [midi, start, gain = 0.5] of notes) {
    const t = tone(midi);
    const off = Math.floor(start * RATE);
    for (let i = 0; i < t.length && off + i < out.length; i++) out[off + i] += t[i] * gain;
  }
  return out;
}

interface Onset {
  midi: number;
  /** The time of the frame that told of it, and when it says the key was struck, in seconds. */
  t: number;
  at: number;
  sure: boolean;
}

/** `expected` and `chord` are what the player is asked for, which may change with what was heard so far. */
function detect(signal: Float32Array, expected?: Set<number> | ((heard: Onset[]) => Set<number>), chord?: Set<number> | ((heard: Onset[]) => Set<number>)) {
  const d = new PitchDetector({ sampleRate: RATE, fftSize: FFT });
  const onsets: Onset[] = [];
  const asked = (of: typeof expected) => (typeof of === 'function' ? of(onsets) : of);
  for (let end = FFT; end <= signal.length; end += HOP) {
    const { on, at, sure } = d.process(signal.subarray(end - FFT, end), asked(expected), (1000 * end) / RATE, asked(chord));
    on.forEach((midi, i) => onsets.push({ midi, t: end / RATE, at: at[i] / 1000, sure: sure.includes(midi) }));
  }
  return onsets;
}

/** A voice near a key, from 0.3 s: its partials under one another, `cents` off the key `t` seconds after it begins. */
function voice(midi: number, cents: (t: number) => number): Float32Array {
  const out = mix(1.2, []);
  let phase = 0;
  for (let i = 0; i < 0.7 * RATE; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * 440 * 2 ** ((midi - 69 + cents(t) / 100) / 12)) / RATE;
    for (let h = 1; h <= 10; h++) out[Math.round(0.3 * RATE) + i] += (0.15 * Math.min(1, t / 0.01) * Math.sin(h * phase)) / h;
  }
  return out;
}

/** The clear keys, and those of them known to be the piano's, with the times of the frame that told of it and of the strike, in seconds. */
function known(signal: Float32Array) {
  const d = new PitchDetector({ sampleRate: RATE, fftSize: FFT });
  const clear: number[] = [];
  const held: { midi: number; t: number; at: number }[] = [];
  for (let end = FFT; end <= signal.length; end += HOP) {
    const r = d.process(signal.subarray(end - FFT, end), undefined, (1000 * end) / RATE);
    clear.push(...r.clear);
    held.push(...r.held.map((k) => ({ midi: k.midi, t: end / RATE, at: k.at / 1000 })));
  }
  return { clear, held };
}

const chord = (notes: number[], at = 0.3) => notes.map((m) => [m, at] as [number, number]);
const keys = (found: { midi: number }[]) => found.map((f) => f.midi).sort((a, b) => a - b);

describe('PitchDetector', () => {
  it('hears every single key from C2 to C7, once and nothing else', () => {
    const wrong: string[] = [];
    for (let midi = 36; midi <= 96; midi++) {
      const found = detect(mix(1, [[midi, 0.3]]));
      if (found.length !== 1 || found[0].midi !== midi) wrong.push(`${midi}: ${found.map((f) => f.midi)}`);
    }
    expect(wrong).toEqual([]);
    // A minute of audio: more than the default time on a busy machine.
  }, 30_000);

  it('answers within about a tenth of a second', () => {
    const found = detect(mix(1, [[60, 0.3]]));
    expect(found[0].t - 0.3).toBeLessThan(0.12);
  });

  it('hears every note of common chords', () => {
    for (const notes of [
      [60, 64, 67],
      [64, 67, 72],
      [55, 59, 62],
      [57, 60, 64],
      [48, 64, 67],
      [48, 55],
      [48, 60],
    ]) {
      expect(keys(detect(mix(1, chord(notes))))).toEqual(notes);
    }
  });

  it('sorts out close low chords and seconds when it knows what to expect', () => {
    for (const notes of [
      [48, 52, 55],
      [64, 65],
      [53, 69, 72],
    ]) {
      expect(keys(detect(mix(1, chord(notes)), new Set(notes)))).toEqual(notes);
    }
  });

  it('follows a melody of overlapping notes', () => {
    const melody = [60, 62, 64, 65, 67, 65, 64, 62, 60];
    const found = detect(mix(3, melody.map((m, i) => [m, 0.3 + i * 0.25] as [number, number])));
    expect(found.map((f) => f.midi)).toEqual(melody);
  });

  it('hears two keys that are not struck quite together', () => {
    for (const apart of [0.015, 0.03, 0.045, 0.06, 0.08]) {
      expect(keys(detect(mix(1, [[60, 0.3], [67, 0.3 + apart]]))), `${apart * 1000} ms apart`).toEqual([60, 67]);
      expect(keys(detect(mix(1, [[52, 0.3 + apart], [67, 0.3]]))), `${apart * 1000} ms apart`).toEqual([52, 67]);
    }
  });

  it('hears a repeated key as separate presses', () => {
    const found = detect(mix(2, [0, 1, 2, 3].map((i) => [67, 0.3 + i * 0.3] as [number, number])));
    expect(found.map((f) => f.midi)).toEqual([67, 67, 67, 67]);
  });

  it('does not hear a held bass note again when the melody moves', () => {
    const found = detect(mix(3, [[48, 0.3], [64, 0.3], [62, 0.8], [60, 1.3], [43, 1.3], [62, 1.8]]));
    expect(keys(found)).toEqual([43, 48, 60, 62, 62, 64]);
  });

  it('hears a soft note it is waiting for', () => {
    const soft = mix(1.2, [[62, 0.3, 0.04]]);
    expect(detect(soft, new Set([62])).map((f) => f.midi)).toEqual([62]);
  });

  it('hears a key through the metronome ticking louder than it, just after it', () => {
    const missed: string[] = [];
    for (const midi of [48, 60, 72]) {
      for (const hz of [TICK_HZ.plain, TICK_HZ.accent]) {
        for (const late of [0, 0.02, 0.04, 0.06]) {
          const signal = mix(1, [[midi, 0.3, 0.05]]);
          for (let i = 0; i < 0.09 * RATE; i++) {
            const t = i / RATE;
            const loud = t < 0.004 ? (1 - Math.cos((Math.PI * t) / 0.004)) / 2 : Math.exp(-87 * (t - 0.004));
            signal[Math.round((0.3 + late) * RATE) + i] += 0.3 * loud * Math.sin(2 * Math.PI * hz * t);
          }
          const heard = keys(detect(withoutTicks(signal, RATE)));
          if (heard.join() !== `${midi}`) missed.push(`${midi}, ${hz} Hz ${late * 1000} ms late: ${heard}`);
        }
      }
    }
    expect(missed).toEqual([]);
  });

  it('is sure of a key played on its own, so that it can count as a wrong note', () => {
    expect(detect(mix(1, [[64, 0.3]]))).toMatchObject([{ midi: 64, sure: true }]);
    expect(detect(mix(1, [[65, 0.3]]), new Set([64]))).toMatchObject([{ midi: 65, sure: true }]);
    expect(detect(mix(1, [[62, 0.3]]), new Set([64]))).toMatchObject([{ midi: 62, sure: true }]);
  });

  it('does not take another key for the one it is asked for', () => {
    const taken: string[] = [];
    for (const played of [48, 60, 67, 74]) {
      const signal = mix(0.7, [[played, 0.3]]);
      for (let asked = played - 12; asked <= played + 12; asked++) {
        if (asked !== played && detect(signal, new Set([asked])).some((f) => f.midi === asked)) taken.push(`${played} for ${asked}`);
      }
    }
    expect(taken).toEqual([]);
  }, 30_000);

  it('hears the right notes of a chord with one wrong key in it', () => {
    // F for E in a C major triad.
    const heard = keys(detect(mix(1, chord([60, 65, 67])), new Set([60, 64, 67])));
    expect(heard).toEqual([60, 65, 67]);
  });

  it('hears a low triad and the melody note over it, struck together', () => {
    const wrong: string[] = [];
    for (const triad of [[48, 52, 55], [47, 50, 55], [48, 53, 57], [50, 55, 59]]) {
      for (const melody of [60, 62, 64, 65, 67]) {
        const asked = [...triad, melody];
        const found = detect(mix(1, chord(asked)), new Set(asked), new Set(asked));
        const heard = keys(found.filter((f) => f.sure || asked.includes(f.midi)));
        if (heard.join() !== asked.join()) wrong.push(`${asked}: ${heard}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 30_000);

  it('takes a key on the partials of its chord as struck with the rest, but not beside a wrong key', () => {
    const asked = new Set([48, 52, 55, 60]);
    expect(keys(detect(mix(1, chord([48, 52, 55])), asked, asked))).toEqual([48, 52, 55, 60]);
    expect(keys(detect(mix(1, chord([48, 52, 55, 61])), asked, asked))).not.toContain(60);
    expect(keys(detect(mix(1, chord([48, 52, 60])), asked, asked))).not.toContain(55);
  });

  it('does not take a chord that rings on for the note asked for after it', () => {
    const triad = new Set([48, 52, 55, 64]);
    for (const next of [60, 67, 72]) {
      const signal = mix(1.8, [...chord([...triad]), [next, 1.2]]);
      const asked = (heard: Onset[]) => (heard.length < triad.size ? triad : new Set([next]));
      const [found, ...more] = detect(signal, asked, asked).slice(triad.size);
      expect(found.midi).toBe(next);
      expect(found.at).toBeGreaterThan(1.1);
      expect(more).toEqual([]);
    }
  });

  it('says when a key was struck, also one of a chord, which it hears later', () => {
    const triad = new Set([48, 52, 55]);
    for (const { at } of [...detect(mix(1, [[60, 0.3]])), ...detect(mix(1, chord([...triad])), triad, triad)]) expect(Math.abs(at - 0.3)).toBeLessThan(0.04);
  });

  it('is never sure of a key an octave from the one it expects, which may be its partial', () => {
    for (const midi of [48, 72]) {
      const found = detect(mix(1, [[midi, 0.3]]), new Set([60]));
      expect(found.filter((f) => f.sure)).toEqual([]);
    }
  });

  it('knows a key by its pitch, which holds from the moment it is struck', () => {
    for (const midi of [43, 60, 72, 84]) {
      const { clear, held } = known(mix(1.2, [[midi, 0.3]]));
      expect(clear).toEqual([midi]);
      expect(held.map((k) => k.midi)).toEqual([midi]);
      expect(Math.abs(held[0].at - 0.3)).toBeLessThan(0.03);
      expect(held[0].t - held[0].at).toBeLessThan(0.24);
    }
  });

  it('takes no voice for a key: a word slides, and a sung note settles into its pitch', () => {
    const word = known(voice(50, (t) => 200 - 900 * t));
    const sung = known(voice(60, (t) => -60 * Math.exp(-t / 0.08)));
    expect(word.clear).not.toEqual([]);
    expect(sung.clear).toContain(60);
    expect([...word.held, ...sung.held]).toEqual([]);
  });

  it('stays quiet with only room noise', () => {
    expect(detect(mix(1.2, []))).toEqual([]);
  });

  it('hears notes and chords struck out of digital silence, and softer ones after them', () => {
    const tune = detect(mix(2.6, [[60, 0.4], [62, 0.9, 0.4], [62, 1.4, 0.3], [64, 1.9, 0.2]], 0));
    expect(tune.map((f) => f.midi)).toEqual([60, 62, 62, 64]);
    for (const c of [[60, 64, 67], [53, 57, 60], [55, 59, 62, 65]]) expect(keys(detect(mix(1, chord(c), 0)))).toEqual(c);
    // The keys of a chord asked for wait for more sound, and by then the silence may have left the frame.
    for (const c of [[48, 60], [48, 52, 55], [55, 59, 62, 65]]) {
      const signal = mix(1, chord(c), 0);
      for (let i = Math.floor(0.26 * RATE); i < signal.length; i++) signal[i] += i % 2 ? 1e-6 : -1e-6;
      expect(keys(detect(signal, new Set(c), new Set(c)))).toEqual(c);
    }
  });

  it('hears a key struck just as the microphone starts', () => {
    // Its first frames still begin with digital silence.
    const missed: string[] = [];
    for (const midi of [43, 55, 64, 71, 79]) {
      for (const after of [0.01, 0.04, 0.07, 0.1, 0.13, 0.16, 0.19, 0.25]) {
        const signal = mix(1.1, [[midi, 0.2 + after, 0.2]]);
        signal.fill(0, 0, Math.floor(0.2 * RATE));
        const heard = keys(detect(signal));
        if (heard.join() !== `${midi}`) missed.push(`${midi} after ${after} s: ${heard}`);
      }
    }
    expect(missed).toEqual([]);
  });

  it('hears soft keys over the rumble of a room', () => {
    const missed: number[] = [];
    for (let midi = 54; midi <= 84; midi += 3) {
      const signal = mix(1.4, [[midi, 0.7, 0.04]]);
      for (let i = 0; i < signal.length; i++) signal[i] += 0.012 * Math.sin((2 * Math.PI * 38 * i) / RATE);
      if (keys(detect(signal)).join() !== `${midi}`) missed.push(midi);
    }
    expect(missed).toEqual([]);
  });
});
