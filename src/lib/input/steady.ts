// Whether a tone that has just begun is a piano's or somebody's voice. A string holds its pitch
// from the moment it is struck, where the voice in a word slides, and even a sung note settles
// into its pitch: so the partials of three stretches just after the attack are compared.
// The limits were chosen on piano recordings at three dynamics, held or let go at once, and on
// words spoken and sung by many voices: they keep 99% of the keys, 96% in a noisy room, and 2%
// of the words.
import type { SpectrumAnalyzer } from './fft';

/** The first stretch begins this long after the strike, clear of the hammer's knock, and each follows the one before, in ms. */
const FROM_MS = 12;
const STRETCH_MS = 65;
const STRETCHES = 3;
/** How far the partials of a tone may drift from the first stretch to a later one, in cents. */
const CENTS = 16;
/** Partials looked at, up to this frequency, each at most this many cents from where the key's would be. */
const PARTIALS = 8;
const TOP_HZ = 4500;
const REACH_CENTS = 70;
/** Partials below this share of the strongest say nothing. */
const SHARE = 0.05;

export interface Struck {
  midi: number;
  /** When, in ms. */
  at: number;
}

interface Partial {
  hz: number;
  height: number;
}

interface Tone extends Struck {
  /** The partials of its first stretch. */
  first: Partial[];
  heard: number;
}

export class Steady {
  private tones: Tone[] = [];
  private mags: Float32Array;

  constructor(
    private readonly fft: SpectrumAnalyzer,
    private readonly rate: number,
  ) {
    this.mags = new Float32Array(Math.ceil((TOP_HZ * 1.1 * fft.size) / rate));
  }

  reset() {
    this.tones = [];
  }

  /** Follows a key struck just now. */
  follow(midi: number, at: number) {
    this.tones.push({ midi, at, first: [], heard: 0 });
  }

  /** Looks at the latest sound, which ends `now`, and returns the keys that have held their pitch since they were struck, once each. */
  hear(frame: Float32Array, now: number): Struck[] {
    const held: Struck[] = [];
    this.tones = this.tones.filter((tone) => {
      while (now >= tone.at + FROM_MS + (tone.heard + 1) * STRETCH_MS) {
        const partials = this.partialsOf(tone, frame, now);
        // Too late to look: the sound has left the frame.
        if (!partials) return false;
        if (!tone.heard) tone.first = partials;
        else if (drift(tone.first, partials) > CENTS) return false;
        if (++tone.heard < STRETCHES) continue;
        held.push({ midi: tone.midi, at: tone.at });
        return false;
      }
      return true;
    });
    return held;
  }

  /** Where the partials of the key are in the tone's next stretch, and how strong. */
  private partialsOf({ midi, at, heard }: Tone, frame: Float32Array, now: number): Partial[] | null {
    const { fft, mags, rate } = this;
    const from = Math.round(frame.length - ((now - at - FROM_MS - heard * STRETCH_MS) * rate) / 1000);
    if (from < 0) return null;
    fft.magnitudes(frame, from, from + Math.floor((STRETCH_MS * rate) / 1000), mags);
    const f0 = 440 * 2 ** ((midi - 69) / 12);
    const out: Partial[] = [];
    for (let h = 1; h <= PARTIALS && h * f0 < TOP_HZ; h++) out.push(this.peakNear(h * f0));
    return out;
  }

  /** The highest point of the spectrum near a frequency, between its bins. */
  private peakNear(hz: number): Partial {
    const { mags } = this;
    const bin = this.rate / this.fft.size;
    const reach = 2 ** (REACH_CENTS / 1200);
    const [lo, hi] = [Math.max(1, Math.floor(hz / reach / bin)), Math.ceil((hz * reach) / bin)];
    let k = lo;
    for (let i = lo; i <= hi; i++) if (mags[i] > mags[k]) k = i;
    if (k === lo || k === hi) return { hz: k * bin, height: mags[k] };
    const [a, b, c] = [mags[k - 1], mags[k], mags[k + 1]].map((v) => Math.log(v + 1e-20));
    const off = (a - c) / (2 * (a - 2 * b + c) || 1);
    return { hz: (k + Math.max(-0.5, Math.min(0.5, off))) * bin, height: mags[k] };
  }
}

/** How far a tone has moved between two stretches, in cents: the middle one of its partials, by their strength. */
function drift(a: Partial[], b: Partial[]): number {
  const moved = a.map((p, i) => ({ cents: Math.abs(1200 * Math.log2(b[i].hz / p.hz)), weight: Math.min(p.height, b[i].height) }));
  const least = SHARE * Math.max(...moved.map((m) => m.weight));
  const strong = moved.filter((m) => m.weight >= least).sort((x, y) => x.cents - y.cents);
  let left = strong.reduce((sum, m) => sum + m.weight, 0) / 2;
  return strong.find((m) => (left -= m.weight) <= 0)?.cents ?? 0;
}
