// The metronome's tick, and how to keep it out of what the microphone's listeners hear. It
// sounds above every partial they use (input/comb.ts), so with everything up there cut away
// it neither masks a note nor passes for the start of one, however close the speaker is to
// the microphone.

/** Hz of the first beat's tick and the others'. */
export const TICK_HZ = { accent: 10800, plain: 9000 };
/** The same for a headset that carries nothing so high. It keeps its ticks from the microphone anyway. */
export const LOW_TICK_HZ = { accent: 1760, plain: 1245 };
/** Everything the listeners use lies below this. */
export const CUT_HZ = 6300;
/** Quality factors of a Butterworth filter of the twelfth order, a pair of poles each. */
const Q = [0.504, 0.541, 0.63, 0.821, 1.307, 3.831];

/** The live signal without the ticks. */
export function cutTicks(source: AudioNode): AudioNode {
  return Q.reduce<AudioNode>((from, q) => {
    const filter = source.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = CUT_HZ;
    // This filter type takes its quality in decibels.
    filter.Q.value = 20 * Math.log10(q);
    from.connect(filter);
    return filter;
  }, source);
}

/** A recording without the ticks, between -1 and 1. */
export function withoutTicks(samples: Int16Array | Float32Array, rate: number): Float32Array {
  const x = new Float32Array(samples.length);
  const scale = samples instanceof Int16Array ? 1 / 32768 : 1;
  for (let i = 0; i < x.length; i++) x[i] = samples[i] * scale;
  const w = 2 * Math.PI * Math.min(CUT_HZ / rate, 0.45);
  const cos = Math.cos(w);
  for (const q of Q) {
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (1 - cos) / 2 / a0;
    const a1 = (-2 * cos) / a0;
    const a2 = (1 - alpha) / a0;
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const y = b0 * (x[i] + 2 * x1 + x2) - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x[i];
      y2 = y1;
      y1 = y;
      x[i] = y;
    }
  }
  return x;
}
