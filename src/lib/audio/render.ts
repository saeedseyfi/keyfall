// Renders a take to one track, for saving to a file: with the piano's recordings where they
// have loaded, else with the synthesised piano.
import type { TakeNote } from '../practice/session';
import { RENDER_RATE, renderPianoTone, zoneOf, type Tone } from './piano';

const synthTones = new Map<number, Float32Array>();

/** A note on the synthesised piano: its tone, pitch shift and loudness curve. */
export function synthTone(midi: number, velocity: number): Tone {
  const zone = zoneOf(midi);
  let data = synthTones.get(zone);
  if (!data) {
    data = renderPianoTone(zone);
    synthTones.set(zone, data);
  }
  const gain = 0.18 + 0.82 * Math.pow(Math.max(0.05, Math.min(1, velocity)), 1.6);
  return { data, rate: RENDER_RATE, start: 0, ratio: Math.pow(2, (midi - zone) / 12), gain };
}

/** Mixes the notes of a take at RENDER_RATE as the piano plays them: same tones, loudness, pitch shift and damping. */
export function renderTake(notes: readonly TakeNote[], toneOf: (midi: number, velocity: number) => Tone | null = () => null): Float32Array {
  const rate = RENDER_RATE;
  const end = notes.reduce((m, n) => Math.max(m, n.end), 0);
  const out = new Float32Array(Math.ceil((end / 1000 + 1.5) * rate));
  for (const n of notes) {
    const { data: tone, rate: toneRate, start: from, ratio, gain } = toneOf(n.midi, n.velocity) ?? synthTone(n.midi, n.velocity);
    const step = (ratio * toneRate) / rate;
    const start = Math.round((n.at / 1000) * rate);
    const held = Math.max(0.08, (n.end - n.at) / 1000);
    // The top octaves have no dampers, so they ring on.
    const tau = n.midi >= 89 ? 0.45 : n.midi < 40 ? 0.12 : 0.07;
    const len = Math.min(out.length - start, Math.floor((tone.length - 2 - from) / step), Math.ceil((held + tau * 8) * rate));
    for (let i = 0; i < len; i++) {
      const p = from + i * step;
      const k = Math.floor(p);
      const s = tone[k] + (tone[k + 1] - tone[k]) * (p - k);
      const t = i / rate;
      out[start + i] += s * gain * (t < held ? 1 : Math.exp(-(t - held) / tau));
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.89) for (let i = 0; i < out.length; i++) out[i] *= 0.89 / peak;
  return out;
}
