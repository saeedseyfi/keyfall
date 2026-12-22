// Finds the attacks in a finished recording and what each one added to the sound. With the
// whole recording at hand it can look on both sides of an attack and learn the room's noise
// first, which the live detector (input/pitch.ts) cannot. Pure, so it runs in tests and in
// the benchmark (bench/takes.ts).
import { CUT_HZ, withoutTicks } from '../audio/ticks';
import { Comb } from '../input/comb';
import { SpectrumAnalyzer } from '../input/fft';

/** The keys listened for: C2 to C7. */
export const LO = 36;
export const HI = 96;

/** Onset analysis: frames of 46 ms, a step of 10 ms, at half a phone's sample rate. */
const FRAME = 1024;
const HOP_S = 0.01;
/** An onset is the growth of the sound over this many steps. */
const LAG = 2;
/** Onsets closer than this are one attack. */
const APART_S = 0.05;
/** How far a peak must stand out from the growth around it, as a share of a typical attack. */
const STAND_OUT = 0.12;

/** Longest and shortest stretch analysed after an attack, in seconds. */
const LONG_S = 0.17;
const SHORT_S = 0.07;
const MAX_PICKS = 6;
/** A key that no attack showed counts only when its strongest partial is at least this share of a typical attack's strongest tone. */
const FAINT = 0.02;
/** It must also add at least this share of how the key already sounded, as a ringing or fading note is no new one. */
const STRUCK_AGAIN = 0.15;
/** Least share of its attack's strongest tone for a key's own to be there. */
const FAINT_TONE = 0.01;
/** A tone stands this far over the middle of the spectrum this many bins either side of it. */
const TONE_OVER = 10;
const TONE_AROUND = 30;

export interface Attack {
  /** Seconds from the start of the recording. */
  at: number;
  /** How clearly it stands out: 1 for the recording's typical attack. */
  strength: number;
  /** Loudness of the sound just after it, in dB. */
  db: number;
  /** Score of each key, from LO, in what the attack added, over the strongest key's. */
  keys: Float32Array;
  /** Spectrum of what the attack added, and the samples it was taken over. */
  added: Float32Array;
  length: number;
  /** The keys found in it with none expected. */
  found: Found[];
}

/** A key found in an attack, strongest first. */
export interface Found {
  midi: number;
  /** Its score over the strongest key's of the attack. */
  share: number;
  /** Its fundamental over the strongest of partials 2 to 4. */
  fundamental: number;
  /** What was left of its score once stronger keys were taken out. */
  kept: number;
}

const strongest = (spec: Float32Array) => spec.reduce((top, v) => Math.max(top, v), 0);

export class Ear {
  readonly rate: number;
  readonly attacks: Attack[] = [];
  /** The strongest tone of a typical attack. */
  private typical = 0;
  private x: Float32Array;
  private comb: Comb;
  private fft: SpectrumAnalyzer;
  private size: number;
  /** The room's level, in dB, and the score of each key in its noise. */
  readonly quiet: number;
  private noise: Float32Array;

  constructor(samples: Int16Array | Float32Array, rate: number) {
    this.rate = rate;
    this.x = withoutTicks(samples, rate);
    this.size = rate > 32000 ? 8192 : 4096;
    this.comb = new Comb(rate, this.size, LO, HI);
    this.fft = new SpectrumAnalyzer(this.size);
    this.quiet = this.quietest();
    this.noise = this.learnNoise();
    const onsets = this.onsets();
    onsets.forEach((o, i) => {
      const { old: _, ...a } = this.look(o.at, onsets[i - 1]?.at, onsets[i + 1]?.at);
      this.attacks.push({ ...a, at: o.at, strength: o.strength, found: this.picks(a) });
    });
    const tones = this.attacks.map((a) => strongest(a.added)).sort((a, b) => a - b);
    this.typical = tones[tones.length >> 1] ?? 0;
  }

  get seconds(): number {
    return this.x.length / this.rate;
  }

  /** Mean power of a stretch, in dB. */
  level(from: number, to: number): number {
    const a = Math.max(0, Math.round(from * this.rate));
    const b = Math.min(this.x.length, Math.round(to * this.rate));
    let sum = 0;
    for (let i = a; i < b; i++) sum += this.x[i] * this.x[i];
    return 10 * Math.log10(sum / Math.max(1, b - a) + 1e-14);
  }

  /** The level of the quietest third of a second: the room, before or after the playing. */
  private quietest(): number {
    let least = 0;
    for (let t = 0; t + 0.3 <= this.seconds; t += 0.1) least = Math.min(least, this.level(t, t + 0.3));
    return least;
  }

  /** The growth of the sound, band by band on a log scale, summed; its peaks are the onsets. */
  private onsets(): { at: number; strength: number }[] {
    const { x, rate } = this;
    const hop = Math.round(HOP_S * rate);
    const frames = Math.floor((x.length - FRAME) / hop);
    if (frames < 20) return [];
    const fft = new SpectrumAnalyzer(FRAME);
    const binHz = rate / FRAME;
    const top = Math.min(FRAME / 2 - 1, Math.floor(CUT_HZ / binHz));
    const bands: [number, number][] = [];
    for (let k = Math.ceil(60 / binHz); k * binHz < 380; k++) bands.push([k, k]);
    for (let k = bands[bands.length - 1][1] + 1; k <= top; ) {
      const to = Math.max(k, Math.round((k * Math.pow(2, 1 / 12)) - 1));
      bands.push([k, Math.min(top, to)]);
      k = to + 1;
    }
    const B = bands.length;
    const spec = new Float32Array(top + 1);
    const grid = new Float32Array(frames * B);
    let loudest = 0;
    for (let t = 0; t < frames; t++) {
      fft.magnitudes(x.subarray(t * hop, t * hop + FRAME), 0, FRAME, spec);
      for (let b = 0; b < B; b++) {
        let s = 0;
        for (let k = bands[b][0]; k <= bands[b][1]; k++) s += spec[k];
        grid[t * B + b] = s;
        if (s > loudest) loudest = s;
      }
    }
    // Each band over its own quiet level, so that a hum or hiss counts for nothing.
    const column = new Float32Array(frames);
    for (let b = 0; b < B; b++) {
      for (let t = 0; t < frames; t++) column[t] = grid[t * B + b];
      const quiet = Math.max(column.slice().sort()[Math.floor(frames * 0.1)] * 2, loudest * 5e-4);
      for (let t = 0; t < frames; t++) grid[t * B + b] = Math.log10(1 + column[t] / quiet);
    }
    const growth = new Float32Array(frames);
    for (let t = LAG; t < frames; t++) {
      let sum = 0;
      for (let b = 0; b < B; b++) {
        const p = (t - LAG) * B + b;
        const before = Math.max(grid[p], b > 0 ? grid[p - 1] : 0, b < B - 1 ? grid[p + 1] : 0);
        sum += Math.max(0, grid[t * B + b] - before);
      }
      growth[t] = sum;
    }
    const peaks: { t: number; v: number }[] = [];
    for (let t = 1; t < frames - 1; t++) {
      if (growth[t] <= 0 || growth[t] < growth[t - 1] || growth[t] < growth[t + 1]) continue;
      let around = 0;
      let n = 0;
      for (let k = Math.max(0, t - 12); k <= Math.min(frames - 1, t + 8); k++, n++) around += growth[k];
      const v = growth[t] - around / n;
      const last = peaks[peaks.length - 1];
      if (last && (t - last.t) * HOP_S < APART_S) {
        if (v > last.v) peaks[peaks.length - 1] = { t, v };
      } else peaks.push({ t, v });
    }
    // A frame shows an attack once the attack is well inside it.
    const found = peaks.map((p) => {
      const at = (p.t * hop + 0.435 * FRAME) / rate;
      return { at, v: p.v, db: this.level(at, at + 0.08) };
    });
    // The room's noise has onsets of its own, but they stay near its level.
    const loud = Math.max(...found.map((p) => p.db));
    const least = Math.max(loud - 40, this.quiet + 7);
    const notes = found.filter((p) => p.db > least);
    if (!notes.length) return [];
    // The typical attack: the median weighed by how much each stands out, as ripples outnumber notes.
    const ranked = notes.map((p) => p.v).sort((a, b) => a - b);
    let half = ranked.reduce((sum, v) => sum + v * v, 0) / 2;
    let typical = ranked[ranked.length - 1];
    for (const v of ranked) {
      half -= v * v;
      if (half <= 0) {
        typical = v;
        break;
      }
    }
    return notes.filter((p) => p.v > STAND_OUT * typical).map((p) => ({ at: p.at, strength: p.v / typical }));
  }

  /** The keys' scores in the quietest stretches of the recording. */
  private learnNoise(): Float32Array {
    const { x, rate, comb } = this;
    const step = Math.round(0.1 * rate);
    const span = Math.round(LONG_S * rate);
    const quiet: { at: number; p: number }[] = [];
    for (let at = 0; at + span <= x.length; at += step) {
      let p = 0;
      for (let i = at; i < at + span; i++) p += x[i] * x[i];
      if (p > 0) quiet.push({ at, p });
    }
    quiet.sort((a, b) => a.p - b.p);
    const out = new Float32Array(comb.keys.length).fill(1e-7);
    const spec = new Float32Array(comb.maxBin + 1);
    const scores = new Float32Array(comb.keys.length);
    const used = quiet.slice(0, Math.max(3, Math.floor(quiet.length * 0.05))).slice(0, 8);
    for (const q of used) {
      this.fft.magnitudes(x.subarray(q.at, q.at + this.size), 0, span, spec);
      comb.salience(spec, scores);
      for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], scores[i]);
    }
    return out;
  }

  /** What the sound gained at a time: its spectrum just after, less its spectrum just before. */
  look(at: number, before = -Infinity, after = Infinity): Omit<Attack, 'at' | 'strength' | 'found'> & { old: Float32Array } {
    const { x, rate, comb } = this;
    const from = Math.round((at + 0.004) * rate);
    const most = Math.min(LONG_S, Math.max(SHORT_S, after - at - 0.012));
    const length = Math.max(256, Math.min(Math.round(most * rate), x.length - from, this.size));
    const end = Math.round((at - 0.012) * rate);
    const back = Math.round(Math.min(length / rate, Math.max(SHORT_S, at - before - 0.02)) * rate);
    const start = Math.max(0, end - back);
    const now = new Float32Array(comb.maxBin + 1);
    this.fft.magnitudes(this.frame(from, length), 0, length, now);
    const added = now.slice();
    const old = new Float32Array(comb.maxBin + 1);
    if (end - start >= 256) {
      this.fft.magnitudes(this.frame(start, end - start), 0, end - start, old);
      // Peaks taken over a shorter stretch are wider: allow for it on both sides.
      for (let k = 0; k <= comb.maxBin; k++) {
        const o = Math.max(old[k], old[k - 1] ?? 0, old[k + 1] ?? 0, old[k - 2] ?? 0, old[k + 2] ?? 0);
        added[k] = Math.max(0, now[k] - 0.9 * o);
      }
    }
    const keys = new Float32Array(comb.keys.length);
    comb.setLength(length);
    comb.measure(added, keys);
    let top = 0;
    for (const s of keys) if (s > top) top = s;
    for (let i = 0; i < keys.length; i++) keys[i] = top > 0 ? keys[i] / top : 0;
    return { db: this.level(at + 0.004, at + 0.004 + Math.min(0.12, length / rate)), keys, added, length, old };
  }

  private frame(from: number, length: number): Float32Array {
    const f = new Float32Array(this.size);
    f.set(this.x.subarray(from, Math.min(this.x.length, from + length)));
    return f;
  }

  keysIn(attack: number, expected: ReadonlySet<number>): Found[] {
    return this.picks(this.attacks[attack], expected);
  }

  toneIn(attack: number, midi: number, others: readonly number[]) {
    return this.tone(this.attacks[attack], midi, others);
  }

  /**
   * Whether an attack added a tone at a key's own pitch, however quiet beside the others:
   * `hidden` when a key in `others` has a partial there, so it can't be told.
   */
  tone(attack: Pick<Attack, 'added' | 'length'>, midi: number, others: readonly number[]): 'there' | 'absent' | 'hidden' {
    const { comb } = this;
    const c = comb.keys[midi - LO];
    if (!c) return 'hidden';
    const [lo, hi] = c.bins[0];
    for (const o of others) {
      const other = comb.keys[o - LO];
      if (other && o < midi && other.bins.some(([a, b]) => a <= hi && b >= lo)) return 'hidden';
    }
    const { added } = attack;
    let at = lo;
    for (let k = lo; k <= hi; k++) if (added[k] > added[at]) at = k;
    // The slope of a neighbour's peak is no tone of its own.
    if (added[at] <= (added[at - 1] ?? 0) || added[at] < (added[at + 1] ?? 0)) return 'absent';
    const around: number[] = [];
    for (let k = Math.max(1, at - TONE_AROUND); k <= Math.min(comb.maxBin, at + TONE_AROUND); k++) around.push(added[k]);
    around.sort((a, b) => a - b);
    const least = Math.max(TONE_OVER * around[around.length >> 1], 3 * this.noise[midi - LO], FAINT_TONE * strongest(added));
    return added[at] > least ? 'there' : 'absent';
  }

  /** The strongest of a key's first partials. */
  private toneOf(spec: Float32Array, midi: number): number {
    const c = this.comb.keys[midi - LO];
    return Math.max(...[1, 2, 3, 4].map((h) => this.comb.peak(spec, c, h)));
  }

  /** Looks around a time for expected keys whose attack did not stand out: the moment that added most of them. */
  lookFor(at: number, expected: ReadonlySet<number>) {
    let best: { at: number; db: number; found: Found[]; keys: Float32Array; share: number } | null = null;
    for (let d = -0.09; d <= 0.0901; d += 0.015) {
      const t = at + d;
      if (t < 0.1 || t > this.seconds - 0.1) continue;
      const a = this.look(t);
      const struck = (midi: number) => this.toneOf(a.added, midi) >= Math.max(FAINT * this.typical, STRUCK_AGAIN * this.toneOf(a.old, midi));
      const found = this.picks(a, expected).filter((f) => !expected.has(f.midi) || struck(f.midi));
      const share = found.filter((f) => expected.has(f.midi)).reduce((sum, f) => sum + f.share, 0);
      if (share > 0 && (!best || share > best.share)) best = { at: t, db: a.db, found, keys: a.keys, share };
    }
    return best;
  }

  /** The keys in an attack, found one at a time, each taken out before the next; expected keys pass on less. */
  picks(attack: Pick<Attack, 'added' | 'length'>, expected?: ReadonlySet<number>): Found[] {
    const { comb, noise } = this;
    const n = comb.keys.length;
    const raw = new Float32Array(n);
    const sal = new Float32Array(n);
    comb.setLength(attack.length);
    comb.measure(attack.added, raw);
    const residual = attack.added.slice();
    const out: Found[] = [];
    const taken = new Set<number>();
    let first = 0;
    for (let round = 0; round < MAX_PICKS; round++) {
      comb.salience(residual, sal, true);
      const rank = (i: number) => sal[i] * (expected?.has(comb.keys[i].midi) ? 1.5 : 1);
      let best = -1;
      for (let i = 0; i < n; i++) {
        if (taken.has(i) || sal[i] < 2 * noise[i]) continue;
        const wanted = expected?.has(comb.keys[i].midi) ?? false;
        if (first > 0 && sal[i] < (wanted ? 0.06 : 0.2) * first) continue;
        if (!wanted && first > 0) {
          if (sal[i] < 0.35 * raw[i]) continue;
          if (out.some((p) => Math.abs(p.midi - comb.keys[i].midi) <= 2 && sal[i] < 0.5 * p.share * first)) continue;
        }
        const f1 = comb.contrast(residual, comb.keys[i], 1);
        const up = Math.max(comb.contrast(residual, comb.keys[i], 2), comb.contrast(residual, comb.keys[i], 3), comb.contrast(residual, comb.keys[i], 4));
        if (!wanted && f1 < 0.1 * up) continue;
        if (best < 0 || rank(i) > rank(best)) best = i;
      }
      if (best < 0) break;
      const c = comb.keys[best];
      const f1 = comb.contrast(residual, c, 1);
      const up = Math.max(comb.contrast(residual, c, 2), comb.contrast(residual, c, 3), comb.contrast(residual, c, 4));
      if (first === 0) first = sal[best];
      out.push({ midi: c.midi, share: sal[best] / first, fundamental: f1 / Math.max(up, 1e-12), kept: sal[best] / Math.max(raw[best], 1e-12) });
      taken.add(best);
      comb.cancel(best, residual, attack.added);
    }
    return out;
  }
}
