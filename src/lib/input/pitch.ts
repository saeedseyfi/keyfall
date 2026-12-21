// Note detection from microphone audio. For each frame (the latest fftSize samples):
// 1. Find the latest attack inside the frame and analyse only the audio after it, so a
//    new note is not smeared over its neighbours by the step at its start. An attack must
//    also rise clear of the room's background, learnt while no key sounds: a fixed level
//    would leave a quiet microphone deaf.
// 2. Score every key by the energy at its partials, take the strongest, subtract its
//    partials (keeping any excess above a smooth envelope, which belongs to other
//    notes) and repeat. This iterative estimation removes octave and overtone ghosts.
// 3. A key goes down when it is picked in two frames in a row, after an attack that
//    made its score grow compared with the audio just before the attack.
// 4. A key is reported as sure, so that it may count as a wrong note, only when it scored
//    clear of its threshold and close to the strongest key of its frame, has its
//    fundamental, and is not a partial of another key that is sounding or expected.
// Pure: no Web Audio, so it is unit tested with synthetic tones and benchmarked on real
// recordings (bench/).
import { midiToFreq } from '../music/theory';
import { SpectrumAnalyzer } from './fft';

/** Samples per analysis frame. */
export const FFT_SIZE = 8192;
/** About how long after a key is struck the detector reports it. */
export const DETECTION_DELAY_MS = 95;

/** Partials scored per key: more for low keys, whose partials are closely spaced. */
const MIN_HARMONICS = 6;
const MAX_HARMONICS = 16;
const PART_STRIDE = MAX_HARMONICS + 3;
const MAX_PARTIALS = 24;
const MAX_FREQ = 6000;
const MAX_NOTES = 6;
const BLOCK = 256;
/** Shortest stretch after an attack worth analysing. */
const MIN_LENGTH = 2048;
const REFRACTORY_MS = 200;
/** How fast the room's background may rise, dB a second: it falls at once. */
const BACKGROUND_RISE_DB = 2;
const RELEASE_FRAMES = 4;
/** How much an attack must raise a key's score to count as a press. */
const RISE = 1.6;
/** Semitones above a sounding key where its partials fall, and below it where they pass for a fundamental. */
const OVERTONES = [12, 19, 24, 28, 31, 34, 36];
const UNDERTONES = [12, 19, 24];

function related(midi: number, other: number): boolean {
  return OVERTONES.includes(midi - other) || UNDERTONES.includes(other - midi);
}

interface Candidate {
  midi: number;
  /** Partials that count towards the score. */
  harmonics: number;
  /** Audio needed after an attack before this key can go down: low keys need more to be told apart. */
  minLength: number;
  /** Half the spacing of its partials, in bins. */
  reach: number;
  /** [firstBin, lastBin] per partial, partial 1 first. */
  bins: [number, number][];
}

/** The detector's settings that the microphone benchmark (bench/) tunes on real recordings. */
export interface DetectorTuning {
  /** Energy jump, after over before, that marks an attack. */
  onsetRatio: number;
  /** Least energy (mean square) of the audio after an attack, however quiet the room. */
  onsetFloor: number;
  /** How far the energy after an attack must rise over the room's background (mean squares); 0 for no such test. */
  onsetAbove: number;
  /** Least level (RMS) of the audio analysed for keys, at the middle sensitivity: the eager end lowers it 12 dB, the strict end raises it 12 dB. */
  levelGate: number;
  /** Look for attacks in the differentiated signal, where a new note stands out over held ones. */
  onsetEmphasis: boolean;
  /** How far ahead expected keys are ranked, how much lower their threshold is, and the least share of the strongest key's score they need. */
  expectedBoost: number;
  expectedEase: number;
  expectedShare: number;
  /** An expected key beside a stronger unexpected key, or among its partials, faces the tests other keys do. */
  strictNeighbours: boolean;
  /** Frames in a row a key that is not expected must be picked before it goes down. */
  confirmFrames: number;
  /** How far over the threshold for unexpected keys a key must score to be sure. */
  sureMargin: number;
  /** Least ratio of the fundamental to the strongest of partials 2 to 4 for a sure key. */
  sureFundamental: number;
  /** Least share of the strongest key's score in its frame for a sure key. */
  sureShare: number;
}

export const DEFAULT_TUNING: DetectorTuning = {
  onsetRatio: 1.5,
  onsetFloor: 1e-8,
  onsetAbove: 4,
  levelGate: 1e-4,
  onsetEmphasis: true,
  expectedBoost: 1.5,
  expectedEase: 0.6,
  expectedShare: 0.08,
  strictNeighbours: true,
  confirmFrames: 2,
  sureMargin: 1,
  sureFundamental: 0.3,
  sureShare: 0.8,
};

export interface DetectorOptions {
  sampleRate: number;
  fftSize?: number;
  lo?: number;
  hi?: number;
  tuning?: Partial<DetectorTuning>;
}

export interface Detection {
  on: number[];
  off: number[];
  /** Keys in `on` heard clearly enough to count even when they were not expected. */
  sure: number[];
}

/** Rough piano string inharmonicity, as in the synth. */
function inharmonicity(midi: number): number {
  return 0.0002 * Math.pow(2, Math.max(0, midi - 48) / 14);
}

export class PitchDetector {
  readonly lo: number;
  readonly hi: number;
  readonly fftSize: number;
  readonly tuning: DetectorTuning;
  /** 0 (strict) to 1 (eager). */
  sensitivity = 0.5;
  private fft: SpectrumAnalyzer;
  private cands: Candidate[] = [];
  private maxBin: number;
  private mags: Float32Array;
  private before: Float32Array;
  private residual: Float32Array;
  private energy: Float32Array;
  /** Block energies attacks are looked for in. */
  private onsetEnergy: Float32Array;
  /** Half-width of a spectral peak in bins, for the current analysis length. */
  private lobe = 4;
  private partialAmps = new Float32Array(PART_STRIDE);
  private rawParts: Float32Array;
  private raw: Float32Array;
  private beforeRaw: Float32Array;
  private sal: Float32Array;
  private floor: Float32Array;
  private active: Uint8Array;
  private absent: Uint8Array;
  private pending: Uint8Array;
  private lastOn: Float64Array;
  /** When last picked: score over the threshold for unexpected keys, fundamental over upper partials, and score over the frame's strongest. */
  private margin: Float32Array;
  private fund: Float32Array;
  private share: Float32Array;
  private frames = 0;
  /** The room's background: the median block energy of quiet frames, quick to fall and slow to rise. */
  private background = 0;
  private lastT = 0;
  private sorted = new Float32Array(0);

  constructor(opts: DetectorOptions) {
    this.lo = opts.lo ?? 36;
    this.hi = opts.hi ?? 96;
    this.fftSize = opts.fftSize ?? FFT_SIZE;
    this.tuning = { ...DEFAULT_TUNING, ...opts.tuning };
    this.fft = new SpectrumAnalyzer(this.fftSize);
    const binHz = opts.sampleRate / this.fftSize;
    this.maxBin = Math.min(this.fftSize / 2 - 1, Math.ceil((MAX_FREQ * 1.1) / binHz));
    for (let m = this.lo; m <= this.hi; m++) {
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
      const minLength = f0 < 87 ? 2 * MIN_LENGTH : f0 < 131 ? 1.5 * MIN_LENGTH : MIN_LENGTH;
      this.cands.push({ midi: m, harmonics, minLength, reach: Math.max(3, Math.min(30, Math.round(f0 / binHz / 2))), bins });
    }
    const n = this.cands.length;
    this.mags = new Float32Array(this.maxBin + 1);
    this.before = new Float32Array(this.maxBin + 1);
    this.residual = new Float32Array(this.maxBin + 1);
    this.energy = new Float32Array(this.fftSize / BLOCK);
    this.onsetEnergy = new Float32Array(this.fftSize / BLOCK);
    this.rawParts = new Float32Array(n * PART_STRIDE);
    this.raw = new Float32Array(n);
    this.beforeRaw = new Float32Array(n);
    this.sal = new Float32Array(n);
    this.floor = new Float32Array(n);
    this.active = new Uint8Array(n);
    this.absent = new Uint8Array(n);
    this.pending = new Uint8Array(n);
    this.lastOn = new Float64Array(n).fill(-1e9);
    this.margin = new Float32Array(n);
    this.fund = new Float32Array(n);
    this.share = new Float32Array(n);
  }

  reset() {
    this.floor.fill(0);
    this.active.fill(0);
    this.absent.fill(0);
    this.pending.fill(0);
    this.lastOn.fill(-1e9);
    this.frames = 0;
    this.background = 0;
  }

  /**
   * Where the latest attack in the frame ends, or -1 if there is none. Compares two
   * blocks with the four before them, which is long enough that the waveform of a
   * low note does not pass for an attack.
   */
  private attackStart(frame: Float32Array): number {
    const e = this.energy;
    const d = this.onsetEnergy;
    const emphasis = this.tuning.onsetEmphasis;
    for (let b = 0; b < e.length; b++) {
      let sum = 0;
      let diff = 0;
      for (let i = b * BLOCK; i < (b + 1) * BLOCK; i++) {
        sum += frame[i] * frame[i];
        if (emphasis && i > 0) diff += (frame[i] - frame[i - 1]) * (frame[i] - frame[i - 1]);
      }
      e[b] = sum / BLOCK;
      d[b] = emphasis ? diff / BLOCK : e[b];
    }
    const { onsetRatio, onsetAbove } = this.tuning;
    const onsetFloor = Math.max(this.tuning.onsetFloor, onsetAbove * this.background);
    for (let b = d.length - 2; b >= 4; b--) {
      const after = (d[b] + d[b + 1]) / 2;
      const before = (d[b - 1] + d[b - 2] + d[b - 3] + d[b - 4]) / 4;
      const attack = emphasis ? after > onsetRatio * before && (e[b] + e[b + 1]) / 2 > onsetFloor : after > onsetRatio * before + onsetFloor;
      if (attack) return (b + 1) * BLOCK;
    }
    return -1;
  }

  /** Learns the room's background from a frame with no attack in it and no key sounding. */
  private trackBackground(t: number, attack: number) {
    const dt = Math.max(0, Math.min(1, (t - this.lastT) / 1000));
    this.lastT = t;
    if (attack >= 0 || this.active.includes(1)) return;
    if (this.sorted.length !== this.energy.length) this.sorted = new Float32Array(this.energy.length);
    this.sorted.set(this.energy);
    this.sorted.sort();
    const median = this.sorted[this.sorted.length >> 1];
    const ceiling = this.background > 0 ? this.background * Math.pow(10, (BACKGROUND_RISE_DB * dt) / 10) : Infinity;
    this.background = Math.min(median, ceiling);
  }

  private setLength(length: number) {
    this.lobe = Math.ceil((3 * this.fftSize) / length) + 1;
  }

  private peak(spec: Float32Array, c: Candidate, h: number): number {
    const r = c.bins[h - 1];
    if (!r) return 0;
    let p = 0;
    for (let k = r[0]; k <= r[1]; k++) if (spec[k] > p) p = spec[k];
    return p;
  }

  /** Height of partial h's peak above the lowest point within half a partial spacing of it. */
  private contrast(spec: Float32Array, c: Candidate, h: number): number {
    const r = c.bins[h - 1];
    if (!r) return 0;
    let bg = Infinity;
    for (let k = Math.max(1, r[0] - c.reach); k <= Math.min(this.maxBin, r[1] + c.reach); k++) {
      if (spec[k] < bg) bg = spec[k];
    }
    return Math.max(0, this.peak(spec, c, h) - bg);
  }

  /**
   * Weighted sum of a key's partials. In what is left after cancelling, a partial
   * counts for at most twice its larger neighbour: a real note has energy in most
   * partials, while the leftovers of other notes show up in only a few. Neighbours
   * shared with notes already taken still count at half their original height.
   */
  private salience(spec: Float32Array, out: Float32Array) {
    const store = spec === this.mags;
    const shared = spec === this.residual ? this.rawParts : null;
    const a = this.partialAmps;
    for (let i = 0; i < this.cands.length; i++) {
      const c = this.cands[i];
      const count = Math.min(c.harmonics + 1, c.bins.length);
      const base = i * PART_STRIDE;
      a.fill(0);
      for (let h = 1; h <= count; h++) a[h] = this.contrast(spec, c, h);
      if (store) this.rawParts.set(a, base);
      const near = (h: number) => (shared ? Math.max(a[h], 0.5 * shared[base + h]) : a[h]);
      let s = Math.min(a[1], 3 * near(2));
      for (let h = 2; h <= c.harmonics; h++) {
        s += Math.min(a[h], 2 * Math.max(near(h - 1), near(h + 1))) / Math.sqrt(h);
      }
      out[i] = s;
    }
  }

  /**
   * Removes key i's partials from the residual, leaving energy above a smooth envelope
   * (drawn through the original heights of the neighbouring partials).
   */
  private cancel(i: number) {
    const c = this.cands[i];
    const amps = c.bins.map((_, k) => this.peak(this.residual, c, k + 1));
    const orig = c.bins.map((_, k) => this.peak(this.mags, c, k + 1));
    amps.forEach((a, k) => {
      if (a <= 0) return;
      const prev = k > 0 ? orig[k - 1] : orig[k + 1] ?? a;
      const next = k + 1 < orig.length ? orig[k + 1] : prev;
      const env = Math.min(a, 1.3 * Math.max((prev + next) / 2, k === 0 ? a * 0.5 : 0));
      const keep = 1 - env / a;
      const [lo, hi] = c.bins[k];
      let at = lo;
      for (let b = lo; b <= hi; b++) if (this.residual[b] > this.residual[at]) at = b;
      const from = Math.max(1, Math.min(lo, at - this.lobe));
      const to = Math.min(this.maxBin, Math.max(hi, at + this.lobe));
      for (let b = from; b <= to; b++) this.residual[b] *= keep;
    });
  }

  /**
   * @param frame the latest fftSize samples
   * @param expected keys the player should be playing now; detected more eagerly
   * @param now time in ms (defaults to 60 frames a second)
   */
  process(frame: Float32Array, expected?: ReadonlySet<number>, now?: number): Detection {
    const n = this.cands.length;
    const N = this.fftSize;
    const t = now ?? this.frames * (1000 / 60);
    this.frames++;
    const on: number[] = [];
    const off: number[] = [];
    const sure: number[] = [];

    const attack = this.attackStart(frame);
    this.trackBackground(t, attack);
    const start = Math.max(0, attack);
    const length = N - start;
    // Too little of a new attack to analyse yet: leave every key as it is for now.
    if (length < MIN_LENGTH) return { on, off, sure };

    // Scores just before the attack, from a window of the same length where possible.
    const beforeLength = Math.min(length, start);
    const compare = attack >= 0 && beforeLength >= 1024;
    if (compare) {
      this.setLength(beforeLength);
      this.fft.magnitudes(frame, start - beforeLength, start, this.before);
      this.salience(this.before, this.beforeRaw);
    }
    this.setLength(length);
    this.fft.magnitudes(frame, start, N, this.mags);
    this.salience(this.mags, this.raw);
    let energy = 0;
    for (let b = start / BLOCK; b < this.energy.length; b++) energy += this.energy[b];
    const level = Math.sqrt((energy * BLOCK) / length);

    for (let i = 0; i < n; i++) {
      const s = this.raw[i];
      const f = this.floor[i];
      if (f === 0) this.floor[i] = s;
      else if (s < f) this.floor[i] = f * 0.85 + s * 0.15;
      else this.floor[i] = Math.min(s, f * 1.002);
    }

    // Take the strongest key that passes, cancel it, repeat.
    const selected = new Map<number, number>();
    const gate = this.tuning.levelGate * Math.pow(0.25, this.sensitivity * 2 - 1);
    if (level >= gate && this.frames > 3) {
      const tOn = 9 - 5 * this.sensitivity;
      this.residual.set(this.mags);
      let first = 0;
      /** 1: take it, 0: skip it and look further down, -1: stop looking. */
      const { expectedBoost, expectedEase, expectedShare, strictNeighbours } = this.tuning;
      const judge = (i: number, s: number): number => {
        const c = this.cands[i];
        let isExpected = expected?.has(c.midi) ?? false;
        // A key beside a stronger key the player was not asked for, or among its partials,
        // is most likely an echo of it: no favours.
        if (isExpected && strictNeighbours) {
          for (const [j, sj] of selected) {
            const m = this.cands[j].midi;
            if (sj > s && !expected?.has(m) && (Math.abs(m - c.midi) <= 2 || related(c.midi, m))) isExpected = false;
          }
        }
        const threshold = this.active[i] ? tOn * 0.4 : isExpected ? tOn * expectedEase : tOn;
        if (s < threshold * Math.max(this.floor[i], 1e-9)) return first === 0 ? -1 : 0;
        // A key whose fundamental is missing is most likely made of other notes' partials.
        const fundamental = this.contrast(this.residual, c, 1);
        const upper = Math.max(this.contrast(this.residual, c, 2), this.contrast(this.residual, c, 3), this.contrast(this.residual, c, 4));
        if (!isExpected && fundamental < 0.1 * upper) return 0;
        const take = () => {
          this.margin[i] = s / (tOn * Math.max(this.floor[i], 1e-9));
          this.fund[i] = fundamental / Math.max(upper, 1e-12);
          this.share[i] = first === 0 ? 1 : s / first;
          return 1;
        };
        if (first === 0) return take();
        if (s < (isExpected ? expectedShare : 0.25) * first) return 0;
        if (isExpected || this.active[i]) return take();
        // Overtones of a stronger note lose most of their score once it is cancelled.
        if (s < 0.35 * this.raw[i]) return 0;
        // So do the edges of a stronger neighbour's peaks.
        for (const [j, sj] of selected) {
          if (Math.abs(this.cands[j].midi - this.cands[i].midi) <= 2 && s < 0.5 * sj) return 0;
        }
        return take();
      };
      // Keys the player is expected to play are tried first among similar scores.
      const rank = (i: number) => this.sal[i] * (expected?.has(this.cands[i].midi) ? expectedBoost : 1);
      const order: number[] = [];
      for (let iter = 0; iter < MAX_NOTES; iter++) {
        this.salience(this.residual, this.sal);
        order.length = 0;
        for (let i = 0; i < n; i++) if (!selected.has(i)) order.push(i);
        order.sort((a, b) => rank(b) - rank(a));
        let pick = -1;
        for (const i of order) {
          if (rank(i) < 0.08 * first) break;
          const verdict = judge(i, this.sal[i]);
          if (verdict < 0) break;
          if (verdict > 0) {
            pick = i;
            break;
          }
        }
        if (pick < 0) break;
        selected.set(pick, this.sal[pick]);
        if (first === 0) first = this.sal[pick];
        this.cancel(pick);
      }
    }

    for (let i = 0; i < n; i++) {
      const midi = this.cands[i].midi;
      const rising = compare && this.raw[i] > RISE * Math.max(this.beforeRaw[i], 1e-9);
      if (selected.has(i)) {
        this.absent[i] = 0;
        if (!this.active[i]) {
          this.pending[i] = rising ? this.pending[i] + 1 : 0;
          const frames = expected?.has(midi) ? 2 : this.tuning.confirmFrames;
          if (this.pending[i] >= frames && length >= this.cands[i].minLength) {
            this.pending[i] = 0;
            this.active[i] = 1;
            this.lastOn[i] = t;
            on.push(midi);
            if (this.isSure(i, selected, expected)) sure.push(midi);
          }
        } else if (rising && t - this.lastOn[i] > REFRACTORY_MS) {
          this.lastOn[i] = t;
          off.push(midi);
          on.push(midi);
          if (this.isSure(i, selected, expected)) sure.push(midi);
        }
      } else {
        this.pending[i] = 0;
        if (this.active[i] && ++this.absent[i] >= RELEASE_FRAMES) {
          this.active[i] = 0;
          this.absent[i] = 0;
          off.push(midi);
        }
      }
    }
    return { on, off, sure };
  }

  /** Whether key i scored clear of its threshold and near the frame's strongest, has its fundamental, and is no partial of a key sounding or expected. */
  private isSure(i: number, selected: ReadonlyMap<number, number>, expected?: ReadonlySet<number>): boolean {
    const { sureMargin, sureFundamental, sureShare } = this.tuning;
    if (this.margin[i] < sureMargin || this.fund[i] < sureFundamental || this.share[i] < sureShare) return false;
    const midi = this.cands[i].midi;
    for (let j = 0; j < this.cands.length; j++) {
      if (j !== i && (this.active[j] || selected.has(j)) && related(midi, this.cands[j].midi)) return false;
    }
    if (expected) for (const e of expected) if (related(midi, e)) return false;
    return true;
  }
}
