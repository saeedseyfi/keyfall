// Renders a take to one track with the synthesised piano's tones, for saving to a file.
import type { TakeNote } from '../practice/session';
import { RENDER_RATE, renderPianoTone, zoneOf } from './piano';

const tones = new Map<number, Float32Array>();

function toneOf(zone: number): Float32Array {
  let tone = tones.get(zone);
  if (!tone) {
    tone = renderPianoTone(zone);
    tones.set(zone, tone);
  }
  return tone;
}

/** Mixes the notes of a take at RENDER_RATE as the synth plays them: same loudness curve, pitch shift and damping. */
export function renderTake(notes: readonly TakeNote[]): Float32Array {
  const rate = RENDER_RATE;
  const end = notes.reduce((m, n) => Math.max(m, n.end), 0);
  const out = new Float32Array(Math.ceil((end / 1000 + 1.5) * rate));
  for (const n of notes) {
    const zone = zoneOf(n.midi);
    const tone = toneOf(zone);
    const ratio = Math.pow(2, (n.midi - zone) / 12);
    const gain = 0.18 + 0.82 * Math.pow(Math.max(0.05, Math.min(1, n.velocity)), 1.6);
    const start = Math.round((n.at / 1000) * rate);
    const held = Math.max(0.08, (n.end - n.at) / 1000);
    // The top octaves have no dampers, so they ring on.
    const tau = n.midi >= 89 ? 0.45 : n.midi < 40 ? 0.12 : 0.07;
    const len = Math.min(out.length - start, Math.floor((tone.length - 2) / ratio), Math.ceil((held + tau * 8) * rate));
    for (let i = 0; i < len; i++) {
      const p = i * ratio;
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
