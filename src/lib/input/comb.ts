// Scores every key of a spectrum by the energy at its partials, and takes a key's partials
// out again so the next one can be found under it. The live detector (pitch.ts) and the
// analysis of a finished recording (takes/hear.ts) both listen with it.
import { midiToFreq } from '../music/theory';

/** Partials scored per key: more for low keys, whose partials are closely spaced. */
const MIN_HARMONICS = 6;
const MAX_HARMONICS = 16;
const PART_STRIDE = MAX_HARMONICS + 3;
const MAX_PARTIALS = 24;
const MAX_FREQ = 6000;
/** Semitones above a sounding key where its partials fall, and below it where they pass for a fundamental. */
const OVERTONES = [12, 19, 24, 28, 31, 34, 36];
export const UNDERTONES = [12, 19, 24];

/** Whether `midi` lies among the partials of `other`, or `other` among its first ones. */
export function related(midi: number, other: number): boolean {
  return OVERTONES.includes(midi - other) || UNDERTONES.includes(other - midi);
}

/** Rough piano string inharmonicity, as in the synth. */
function inharmonicity(midi: number): number {
  return 0.0002 * Math.pow(2, Math.max(0, midi - 48) / 14);
}

export interface CombKey {
  midi: number;
  freq: number;
  /** Partials that count towards the score. */
  harmonics: number;
  /** Half the spacing of its partials, in bins. */
  reach: number;
  /** [firstBin, lastBin] per partial, partial 1 first. */
  bins: [number, number][];
}

export class Comb {
  readonly keys: CombKey[] = [];
  /** The highest bin any partial reaches: spectra need maxBin + 1 bins. */
  readonly maxBin: number;
  /** Half-width of a spectral peak in bins, for the current analysis length. */
  private lobe = 4;
  private amps = new Float32Array(PART_STRIDE);
  /** Partial heights of the last spectrum measured, per key. */
  private parts: Float32Array;

  constructor(
    sampleRate: number,
    readonly fftSize: number,
    lo: number,
    hi: number,
  ) {
    const binHz = sampleRate / fftSize;
    this.maxBin = Math.min(fftSize / 2 - 1, Math.ceil((MAX_FREQ * 1.1) / binHz));
    for (let m = lo; m <= hi; m++) {
      const f0 = midiToFreq(m);
      const B = inharmonicity(m);
      const bins: [number, number][] = [];
      for (let h = 1; h <= MAX_PARTIALS; h++) {
        const f = h * f0 * Math.sqrt(1 + B * h * h);
        if (f > MAX_FREQ) break;
        const tol = Math.pow(2, Math.min(25 + 5 * h, 50) / 1200);
        const c = Math.round(f / binHz);
        const a = Math.min(c - 1, Math.floor(f / tol / binHz));
        const b = Math.max(c + 1, Math.ceil((f * tol) / binHz));
        bins.push([Math.max(1, a), Math.min(this.maxBin, b)]);
      }
      const harmonics = Math.min(bins.length, Math.max(MIN_HARMONICS, Math.min(MAX_HARMONICS, Math.floor(1000 / f0))));
      this.keys.push({ midi: m, freq: f0, harmonics, reach: Math.max(3, Math.min(30, Math.round(f0 / binHz / 2))), bins });
    }
    this.parts = new Float32Array(this.keys.length * PART_STRIDE);
  }

  /** Sets how many samples the spectra were taken over, which sets how wide their peaks are. */
  setLength(length: number) {
    this.lobe = Math.ceil((3 * this.fftSize) / length) + 1;
  }

  peak(spec: Float32Array, c: CombKey, h: number): number {
    const r = c.bins[h - 1];
    if (!r) return 0;
    let p = 0;
    for (let k = r[0]; k <= r[1]; k++) if (spec[k] > p) p = spec[k];
    return p;
  }

  /** Whether partial h's highest point is a peak of its own, and not the slope of one beyond its band, which is another key's. */
  private ownPeak(spec: Float32Array, c: CombKey, h: number): boolean {
    const r = c.bins[h - 1];
    if (!r) return false;
    let at = r[0];
    for (let k = r[0]; k <= r[1]; k++) if (spec[k] > spec[at]) at = k;
    return !(at === r[0] && spec[at - 1] > spec[at]) && !(at === r[1] && spec[at + 1] > spec[at]);
  }

  /** Height of partial h's peak above the lowest point within half a partial spacing of it. */
  contrast(spec: Float32Array, c: CombKey, h: number): number {
    const r = c.bins[h - 1];
    if (!r) return 0;
    let bg = Infinity;
    for (let k = Math.max(1, r[0] - c.reach); k <= Math.min(this.maxBin, r[1] + c.reach); k++) {
      if (spec[k] < bg) bg = spec[k];
    }
    return Math.max(0, this.peak(spec, c, h) - bg);
  }

  /** Scores every key and remembers the heights of its partials, for scoring what is left after cancelling. */
  measure(spec: Float32Array, out: Float32Array) {
    this.score(spec, out, true, false);
  }

  /**
   * Weighted sum of a key's partials. In what is `left` after cancelling, a partial
   * counts for at most twice its larger neighbour: a real note has energy in most
   * partials, while the leftovers of other notes show up in only a few. Neighbours
   * shared with notes already taken still count at half their original height.
   * There a partial must also have a peak of its own, or a key would be found on the
   * slopes of its neighbour's.
   */
  salience(spec: Float32Array, out: Float32Array, left = false) {
    this.score(spec, out, false, left);
  }

  private score(spec: Float32Array, out: Float32Array, store: boolean, left: boolean) {
    const shared = left ? this.parts : null;
    const a = this.amps;
    for (let i = 0; i < this.keys.length; i++) {
      const c = this.keys[i];
      const count = Math.min(c.harmonics + 1, c.bins.length);
      const base = i * PART_STRIDE;
      a.fill(0);
      for (let h = 1; h <= count; h++) a[h] = left && !this.ownPeak(spec, c, h) ? 0 : this.contrast(spec, c, h);
      if (store) this.parts.set(a, base);
      const near = (h: number) => (shared ? Math.max(a[h], 0.5 * shared[base + h]) : a[h]);
      let s = Math.min(a[1], 3 * near(2));
      for (let h = 2; h <= c.harmonics; h++) {
        s += Math.min(a[h], 2 * Math.max(near(h - 1), near(h + 1))) / Math.sqrt(h);
      }
      out[i] = s;
    }
  }

  /**
   * Removes key i's partials from `residual`, leaving energy above a smooth envelope
   * (drawn through the heights of the neighbouring partials in the whole spectrum).
   */
  cancel(i: number, residual: Float32Array, whole: Float32Array) {
    const c = this.keys[i];
    const amps = c.bins.map((_, k) => this.peak(residual, c, k + 1));
    const orig = c.bins.map((_, k) => this.peak(whole, c, k + 1));
    amps.forEach((a, k) => {
      if (a <= 0) return;
      const prev = k > 0 ? orig[k - 1] : orig[k + 1] ?? a;
      const next = k + 1 < orig.length ? orig[k + 1] : prev;
      const env = Math.min(a, 1.3 * Math.max((prev + next) / 2, k === 0 ? a * 0.5 : 0));
      const keep = 1 - env / a;
      const [lo, hi] = c.bins[k];
      let at = lo;
      for (let b = lo; b <= hi; b++) if (residual[b] > residual[at]) at = b;
      const from = Math.max(1, Math.min(lo, at - this.lobe));
      const to = Math.min(this.maxBin, Math.max(hi, at + this.lobe));
      for (let b = from; b <= to; b++) residual[b] *= keep;
    });
  }
}
