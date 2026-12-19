// Radix-2 FFT for the microphone detector. The window can start part way into the
// frame, so a note that began inside the frame is analysed without the step at its
// start (which would smear its energy over neighbouring keys).

interface WindowShape {
  w: Float32Array;
  /** Divides magnitudes so a sine of amplitude A peaks close to A. */
  norm: number;
}

export class SpectrumAnalyzer {
  readonly size: number;
  private re: Float64Array;
  private im: Float64Array;
  private rev: Uint32Array;
  private cos: Float64Array;
  private sin: Float64Array;
  private windows = new Map<number, WindowShape>();

  constructor(size: number) {
    if (size < 4 || (size & (size - 1)) !== 0) throw new Error('FFT size must be a power of two');
    this.size = size;
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
    this.rev = new Uint32Array(size);
    for (let i = 1, j = 0; i < size; i++) {
      let bit = size >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      this.rev[i] = j;
    }
    this.cos = new Float64Array(size / 2);
    this.sin = new Float64Array(size / 2);
    for (let k = 0; k < size / 2; k++) {
      this.cos[k] = Math.cos((-2 * Math.PI * k) / size);
      this.sin[k] = Math.sin((-2 * Math.PI * k) / size);
    }
  }

  private window(length: number): WindowShape {
    let shape = this.windows.get(length);
    if (!shape) {
      const w = new Float32Array(length);
      let sum = 0;
      for (let i = 0; i < length; i++) {
        const x = (2 * Math.PI * i) / (length - 1);
        w[i] = 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x);
        sum += w[i];
      }
      shape = { w, norm: sum / 2 };
      this.windows.set(length, shape);
    }
    return shape;
  }

  /**
   * Magnitude spectrum of frame[from..to) under a Blackman window over that part.
   * Fills `out` (bins 0 .. out.length - 1) and returns it.
   */
  magnitudes(frame: Float32Array, from: number, to: number, out: Float32Array): Float32Array {
    const n = this.size;
    const { re, im, rev } = this;
    const { w, norm } = this.window(to - from);
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      re[j] = i < from || i >= to ? 0 : frame[i] * w[i - from];
      im[j] = 0;
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const cr = this.cos[k * step];
          const ci = this.sin[k * step];
          const a = i + k;
          const b = a + half;
          const tr = re[b] * cr - im[b] * ci;
          const ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
    const bins = Math.min(out.length, n / 2);
    for (let k = 0; k < bins; k++) out[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]) / norm;
    return out;
  }
}
