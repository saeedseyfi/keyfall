// Plays generated material (ear tests, rhythms, tunes to play back) on the piano, timed on
// the audio clock, and says when each beat falls on the clock that input events use.
import type { Sound } from '../music/generate';
import { audio } from './engine';
import { piano } from './piano';
import { click } from './scheduler';

export interface Played {
  /** performance.now() time of beat 0, the first beat after the clicks. */
  start: number;
  /** performance.now() time the last sound ends. */
  end: number;
  msPerBeat: number;
}

export interface PlayOptions {
  /** Clicks of a count-in before beat 0, one per beat. */
  countIn?: number;
  /** Beats from beat 0 that keep clicking, quieter, as a pulse to tap with. */
  pulse?: number;
  /** Beats in a bar, for the accented clicks. */
  bar?: number;
  /** Seconds from now before anything sounds. */
  delay?: number;
}

/** Plays sounds at a tempo; call from a user gesture the first time, so sound may start. */
export function playSounds(sounds: Sound[], bpm: number, { countIn = 0, pulse = 0, bar = 4, delay = 0 }: PlayOptions = {}): Played {
  const ctx = audio.ensure();
  piano.prepare([...new Set(sounds.map((s) => s.midi))]);
  const spb = 60 / bpm;
  const t0 = ctx.currentTime + 0.12 + delay + countIn * spb;
  for (let i = 0; i < countIn; i++) click(t0 - (countIn - i) * spb, i % bar === 0, 0.8);
  for (let b = 0; b < pulse; b++) click(t0 + b * spb, b % bar === 0, 0.45);
  for (const s of sounds) piano.playNote(s.midi, s.velocity, t0 + s.at * spb, s.dur * spb);
  const start = performance.now() + (t0 - ctx.currentTime) * 1000;
  const length = Math.max(0, pulse, ...sounds.map((s) => s.at + s.dur));
  return { start, end: start + length * spb * 1000, msPerBeat: spb * 1000 };
}
