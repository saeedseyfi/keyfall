// A synthesized piano. Each zone of three semitones gets one rendered tone (additive
// synthesis with stretched partials, two-stage decay, detuned unison strings and a
// hammer thump). Notes are played from the nearest zone with a small pitch shift.
import { midiToFreq } from '../music/theory';
import { audio } from './engine';

export const RENDER_RATE = 32000;
const ZONE_STEP = 3;
const FIRST_ZONE = 22;
const LAST_ZONE = 106;

export function zoneOf(midi: number): number {
  const z = FIRST_ZONE + ZONE_STEP * Math.round((midi - FIRST_ZONE) / ZONE_STEP);
  return Math.max(FIRST_ZONE, Math.min(LAST_ZONE, z));
}

/** Small seeded generator, so a key always renders the same way. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Renders one piano tone at mezzo-forte. Pure and deterministic: usable in tests. */
export function renderPianoTone(midi: number, rate = RENDER_RATE): Float32Array {
  const random = seeded(midi * 7919 + 17);
  const f0 = midiToFreq(midi);
  const seconds = Math.max(1.4, Math.min(6, 4.6 - (midi - 60) * 0.05));
  const n = Math.floor(seconds * rate);
  const out = new Float64Array(n);

  const B = 0.0002 * Math.pow(2, Math.max(0, midi - 48) / 14);
  const t60Fast = 1.3 * Math.pow(2, -(midi - 60) / 24);
  const t60Slow = 9 * Math.pow(2, -(midi - 60) / 18);
  const maxF = Math.min(rate * 0.45, 9500);
  const strike = 1 / 8;
  const ln1000 = Math.log(1000);

  for (let k = 1; k <= 40; k++) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    if (fk > maxF) break;
    let amp = (1 / Math.pow(k, 1.05)) * Math.abs(Math.sin(Math.PI * k * strike));
    amp *= 1 - Math.exp(-fk / 160); // weak radiation of deep partials
    amp /= 1 + Math.pow(fk / 4200, 2);
    if (amp < 1e-4) continue;
    const slowdown = 1 + (k - 1) * 0.2;
    const dFast = Math.exp(-ln1000 / (rate * (t60Fast / slowdown)));
    const dSlow = Math.exp(-ln1000 / (rate * (t60Slow / slowdown)));
    // Two strings, slightly detuned, for the low partials where beating is audible.
    // The hammer strikes both at once, so they start in phase.
    const strings = k <= 8 ? [-0.00035, 0.00035] : [0];
    const phase = random() * 2 * Math.PI;
    for (const detune of strings) {
      const w = (2 * Math.PI * fk * (1 + detune)) / rate;
      const c = 2 * Math.cos(w);
      let y1 = Math.sin(phase - w);
      let y2 = Math.sin(phase - 2 * w);
      let eFast = 0.68 * amp / strings.length;
      let eSlow = 0.32 * amp / strings.length;
      for (let i = 0; i < n; i++) {
        const y = c * y1 - y2;
        y2 = y1;
        y1 = y;
        out[i] += y * (eFast + eSlow);
        eFast *= dFast;
        eSlow *= dSlow;
      }
    }
  }

  // Hammer thump: short low-passed noise burst.
  const thumpLen = Math.floor(0.04 * rate);
  const cutoff = Math.min(0.5, (f0 * 6) / rate);
  let lp = 0;
  for (let i = 0; i < thumpLen; i++) {
    lp += cutoff * (random() * 2 - 1 - lp);
    out[i] += lp * 0.25 * Math.exp(-i / (0.006 * rate));
  }

  // Attack ramp, tail fade, normalisation.
  const attack = Math.floor(0.0015 * rate);
  for (let i = 0; i < attack; i++) out[i] *= i / attack;
  const fade = Math.floor(0.25 * rate);
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const target = 0.75 * (midi > 84 ? 1 - (midi - 84) * 0.012 : 1);
  const g = peak > 0 ? target / peak : 0;
  const res = new Float32Array(n);
  for (let i = 0; i < n; i++) res[i] = out[i] * g;
  return res;
}

interface Voice {
  midi: number;
  src: AudioScheduledSourceNode;
  gain: GainNode;
  start: number;
  released: boolean;
}

const idle: (cb: () => void) => void =
  typeof window !== 'undefined' && 'requestIdleCallback' in window
    ? (cb) => window.requestIdleCallback(() => cb(), { timeout: 200 })
    : (cb) => setTimeout(cb, 0);

class PianoSynth {
  private buffers = new Map<number, AudioBuffer>();
  private queue: number[] = [];
  private rendering = false;
  private voices = new Map<number, Voice[]>();
  private sustain = false;
  private sustained = new Set<number>();
  /** performance.now() time at which each key last started sounding. */
  private startedAt = new Map<number, number>();

  constructor() {
    // Render from the middle of the keyboard outwards.
    const zones: number[] = [];
    for (let z = FIRST_ZONE; z <= LAST_ZONE; z += ZONE_STEP) zones.push(z);
    zones.sort((a, b) => Math.abs(a - 61) - Math.abs(b - 61));
    this.queue = zones;
  }

  /** Starts background rendering, prioritising the given notes. */
  prepare(midis: number[] = []) {
    const first = [...new Set(midis.map(zoneOf))].filter((z) => !this.buffers.has(z));
    this.queue = [...first, ...this.queue.filter((z) => !first.includes(z))];
    this.pump();
  }

  get ready(): boolean {
    return this.queue.length === 0;
  }

  private pump() {
    if (this.rendering || this.queue.length === 0) return;
    this.rendering = true;
    idle(() => {
      const z = this.queue.shift();
      if (z !== undefined && !this.buffers.has(z)) this.buffers.set(z, toBuffer(renderPianoTone(z)));
      this.rendering = false;
      this.pump();
    });
  }

  /** Starts a note now or at audio time `when`. */
  noteOn(midi: number, velocity = 0.8, when?: number): Voice | null {
    const ctx = audio.ensure();
    const t = Math.max(ctx.currentTime, when ?? ctx.currentTime);
    this.stopVoices(midi, t, 0.03);
    this.sustained.delete(midi);

    this.startedAt.set(midi, performance.now() + (t - ctx.currentTime) * 1000);
    const v = Math.max(0.05, Math.min(1, velocity));
    const gain = ctx.createGain();
    gain.gain.value = 0.18 + 0.82 * Math.pow(v, 1.6);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(16000, Math.max(500, midiToFreq(midi) * (4 + 40 * v * v)));
    filter.Q.value = 0.5;
    filter.connect(gain);
    gain.connect(audio.bus);

    let src: AudioScheduledSourceNode;
    const zone = zoneOf(midi);
    const buf = this.buffers.get(zone);
    if (buf) {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = Math.pow(2, (midi - zone) / 12);
      s.connect(filter);
      s.start(t);
      src = s;
    } else {
      // Not rendered yet: a soft fallback tone.
      this.prepare([midi]);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = midiToFreq(midi);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.5, t + 0.005);
      env.gain.setTargetAtTime(0, t + 0.005, 0.6);
      osc.connect(env);
      env.connect(filter);
      osc.start(t);
      osc.stop(t + 4);
      src = osc;
    }
    const voice: Voice = { midi, src, gain, start: t, released: false };
    const list = this.voices.get(midi) ?? [];
    list.push(voice);
    this.voices.set(midi, list);
    src.onended = () => {
      const l = this.voices.get(midi);
      if (l) this.voices.set(midi, l.filter((x) => x !== voice));
      gain.disconnect();
    };
    return voice;
  }

  noteOff(midi: number, when?: number) {
    if (this.sustain) {
      this.sustained.add(midi);
      return;
    }
    const ctx = audio.ctx;
    if (!ctx) return;
    this.release(midi, Math.max(ctx.currentTime, when ?? ctx.currentTime));
  }

  /** Whether the synth started this key within the last `ms` (so a microphone could be hearing it). */
  startedWithin(midi: number, ms: number): boolean {
    const at = this.startedAt.get(midi);
    if (at === undefined) return false;
    const ago = performance.now() - at;
    return ago > -50 && ago < ms;
  }

  /** Plays a note of known length (accompaniment, listen mode). */
  playNote(midi: number, velocity: number, when: number, duration: number) {
    const v = this.noteOn(midi, velocity, when);
    if (!v) return;
    const off = v.start + Math.max(0.08, duration * 0.96);
    this.releaseVoice(v, off);
  }

  setSustain(on: boolean) {
    this.sustain = on;
    if (!on) {
      const ctx = audio.ctx;
      if (!ctx) return;
      for (const m of this.sustained) this.release(m, ctx.currentTime);
      this.sustained.clear();
    }
  }

  /** Silences notes scheduled to start in the future (after a seek or pause). */
  cancelScheduled() {
    const ctx = audio.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const list of this.voices.values()) {
      for (const v of list) {
        if (v.start > now + 0.005) {
          try {
            v.src.stop();
          } catch {
            /* already stopped */
          }
          v.gain.gain.cancelScheduledValues(now);
          v.gain.gain.value = 0;
        }
      }
    }
  }

  allOff() {
    const ctx = audio.ctx;
    if (!ctx) return;
    this.sustained.clear();
    for (const m of [...this.voices.keys()]) this.stopVoices(m, ctx.currentTime, 0.05);
  }

  private release(midi: number, t: number) {
    for (const v of this.voices.get(midi) ?? []) if (!v.released) this.releaseVoice(v, t);
  }

  private releaseVoice(v: Voice, t: number) {
    v.released = true;
    // The top octaves have no dampers on a real piano, so they ring on.
    const tau = v.midi >= 89 ? 0.45 : v.midi < 40 ? 0.12 : 0.07;
    const g = v.gain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0, t, tau);
    try {
      v.src.stop(t + tau * 8);
    } catch {
      /* already stopped */
    }
  }

  private stopVoices(midi: number, t: number, tau: number) {
    for (const v of this.voices.get(midi) ?? []) {
      if (v.start >= t) continue;
      v.released = true;
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0, t, tau);
      try {
        v.src.stop(t + tau * 8);
      } catch {
        /* already stopped */
      }
    }
  }
}

function toBuffer(data: Float32Array): AudioBuffer {
  const buf = new AudioBuffer({ length: data.length, sampleRate: RENDER_RATE, numberOfChannels: 1 });
  buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  return buf;
}

export const piano = new PianoSynth();
