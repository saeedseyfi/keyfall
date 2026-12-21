// The piano: recordings of a Steinway model B from the University of Iowa Musical Instrument
// Samples, every third key at pp, mf and ff, tuned and levelled by scripts/piano-samples.mjs.
// A note plays the nearest recorded key at the dynamic nearest its velocity, shifted by at
// most a semitone and a half. Until its recording has loaded, a soft tone stands in, and where
// the recordings can't be loaded, a synthesised piano does.
import { midiToFreq } from '../music/theory';
import { audio } from './engine';
import { LAYERS, SAMPLES, SAMPLE_KEYS } from './samples';

export type Layer = (typeof LAYERS)[number];

/** The recorded key that plays `midi`. */
export function keyOf(midi: number): number {
  const first = SAMPLE_KEYS[0];
  const last = SAMPLE_KEYS[SAMPLE_KEYS.length - 1];
  return Math.max(first, Math.min(last, first + 3 * Math.round((midi - first) / 3)));
}

/** The recorded dynamic nearest a velocity. */
export function layerOf(velocity: number): Layer {
  return LAYERS.reduce((a, b) => (Math.abs(b.velocity - velocity) < Math.abs(a.velocity - velocity) ? b : a));
}

/** The level in dB of a velocity, through the recorded dynamics' levels and on along the end slopes. */
export function dbOf(velocity: number): number {
  const v = Math.max(0.05, Math.min(1, velocity));
  const above = LAYERS.findIndex((l) => l.velocity > v);
  const i = above < 0 ? LAYERS.length - 2 : Math.max(0, above - 1);
  const a = LAYERS[i];
  const b = LAYERS[i + 1];
  return a.db + ((b.db - a.db) * (v - a.velocity)) / (b.velocity - a.velocity);
}

/** How a recording plays a note: its pitch ratio and gain. */
export function sampleVoice(midi: number, velocity: number, layer: Layer = layerOf(velocity)) {
  const key = keyOf(midi);
  const { cents, gain } = SAMPLES[`${layer.name}-${key}`];
  return {
    name: `${layer.name}-${key}`,
    ratio: Math.pow(2, (midi - key) / 12 + cents / 1200),
    gain: gain * Math.pow(10, (dbOf(velocity) - layer.db) / 20),
  };
}

/** A tone to mix offline: its samples, where the note starts in them, and how to play it. */
export interface Tone {
  data: Float32Array;
  rate: number;
  start: number;
  ratio: number;
  gain: number;
}

interface Recording {
  buffer: AudioBuffer;
  /** Seconds into the buffer where the attack starts, past any silence the decoder adds. */
  offset: number;
}

/** Where the attack starts: 4 ms before the first sample above a tenth of the peak, as the recordings were cut. */
function attackOf(buffer: AudioBuffer): number {
  const d = buffer.getChannelData(0);
  let peak = 0;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  let i = 0;
  while (i < d.length && Math.abs(d[i]) < 0.1 * peak) i++;
  return Math.max(0, i / buffer.sampleRate - 0.004);
}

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

/**
 * Renders one synthesised piano tone at mezzo-forte, the stand-in where the recordings can't
 * load. Its partials are harmonic, so it measures in tune whatever the speaker does to its
 * fundamental. Pure and deterministic: usable in tests.
 */
export function renderPianoTone(midi: number, rate = RENDER_RATE): Float32Array {
  const random = seeded(midi * 7919 + 17);
  const f0 = midiToFreq(midi);
  const seconds = Math.max(1.4, Math.min(6, 4.6 - (midi - 60) * 0.05));
  const n = Math.floor(seconds * rate);
  const out = new Float64Array(n);

  const t60Fast = 1.3 * Math.pow(2, -(midi - 60) / 24);
  const t60Slow = 9 * Math.pow(2, -(midi - 60) / 18);
  const maxF = Math.min(rate * 0.45, 9500);
  const strike = 1 / 8;
  const ln1000 = Math.log(1000);

  for (let k = 1; k <= 40; k++) {
    const fk = k * f0;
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

class Piano {
  private recordings = new Map<string, Recording | 'loading' | 'failed'>();
  private wanted: string[] = [];
  private fetching = 0;
  private decoder: BaseAudioContext | null = null;
  private everyKey = false;
  private buffers = new Map<number, AudioBuffer>();
  private queue: number[] = [];
  private rendering = false;
  private voices = new Map<number, Voice[]>();
  private sustain = false;
  private sustained = new Set<number>();
  /** performance.now() time at which each key last started sounding. */
  private startedAt = new Map<number, number>();

  /** Loads the recordings for these notes first: each key's mf, then its pp and ff. Then mf for every key. */
  prepare(midis: number[] = []) {
    const keys = [...new Set(midis.map(keyOf))];
    const names = [...keys.map((k) => `mf-${k}`), ...keys.flatMap((k) => [`pp-${k}`, `ff-${k}`])];
    for (const n of names) if (this.recordings.get(n) === 'failed') this.recordings.delete(n);
    this.want(names, true);
    this.wantEveryKey();
  }

  private wantEveryKey() {
    if (this.everyKey) return;
    this.everyKey = true;
    this.want([...SAMPLE_KEYS].sort((a, b) => Math.abs(a - 60) - Math.abs(b - 60)).map((k) => `mf-${k}`), false);
  }

  private want(names: string[], first: boolean) {
    const fresh = names.filter((n) => !this.recordings.has(n));
    this.wanted = first ? [...fresh, ...this.wanted.filter((n) => !fresh.includes(n))] : [...this.wanted, ...fresh.filter((n) => !this.wanted.includes(n))];
    this.fetchNext();
  }

  private fetchNext() {
    if (typeof fetch === 'undefined' || typeof document === 'undefined') return;
    while (this.fetching < 4 && this.wanted.length > 0) {
      const name = this.wanted.shift()!;
      if (this.recordings.has(name)) continue;
      this.recordings.set(name, 'loading');
      this.fetching++;
      fetch(new URL(`piano/${name}.mp3`, document.baseURI))
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.arrayBuffer();
        })
        .then((bytes) => this.decoderContext().decodeAudioData(bytes))
        .then((buffer) => this.recordings.set(name, { buffer, offset: attackOf(buffer) }))
        .catch(() => this.recordings.set(name, 'failed'))
        .finally(() => {
          this.fetching--;
          this.fetchNext();
        });
    }
  }

  /** Decodes at the recordings' own rate, which keeps them small, without waiting for the playing context. */
  private decoderContext(): BaseAudioContext {
    if (!this.decoder) {
      try {
        this.decoder = new OfflineAudioContext(1, 1, 32000);
      } catch {
        this.decoder = audio.ensure();
      }
    }
    return this.decoder;
  }

  /** The loaded recording that plays a note, at its velocity's dynamic or else the nearest loaded one, and starts loading what's missing. */
  private recordingFor(midi: number, velocity: number): { recording: Recording; layer: Layer } | null {
    const key = keyOf(midi);
    const wanted = layerOf(velocity);
    this.want([`${wanted.name}-${key}`, `mf-${key}`], true);
    this.wantEveryKey();
    const order = [...LAYERS].sort((a, b) => Math.abs(a.velocity - wanted.velocity) - Math.abs(b.velocity - wanted.velocity));
    for (const layer of order) {
      const r = this.recordings.get(`${layer.name}-${key}`);
      if (r && typeof r === 'object') return { recording: r, layer };
    }
    return null;
  }

  /** The recording that would play a note, to mix offline, if it has loaded. */
  tone(midi: number, velocity: number): Tone | null {
    const found = this.recordingFor(midi, velocity);
    if (!found) return null;
    const { buffer, offset } = found.recording;
    const { ratio, gain } = sampleVoice(midi, velocity, found.layer);
    return { data: buffer.getChannelData(0), rate: buffer.sampleRate, start: offset * buffer.sampleRate, ratio, gain };
  }

  private renderSynth(zone: number) {
    if (this.buffers.has(zone) || this.queue.includes(zone)) return;
    this.queue.push(zone);
    this.pump();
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
    gain.connect(audio.bus);

    let src: AudioScheduledSourceNode;
    const found = this.recordingFor(midi, v);
    const zone = zoneOf(midi);
    const synth = this.buffers.get(zone);
    if (found) {
      const { ratio, gain: g } = sampleVoice(midi, v, found.layer);
      gain.gain.value = g;
      const s = ctx.createBufferSource();
      s.buffer = found.recording.buffer;
      s.playbackRate.value = ratio;
      s.connect(gain);
      s.start(t, found.recording.offset);
      src = s;
    } else {
      // The synthesised piano, brighter the harder the key is struck.
      gain.gain.value = 0.18 + 0.82 * Math.pow(v, 1.6);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = Math.min(16000, Math.max(500, midiToFreq(midi) * (4 + 40 * v * v)));
      filter.Q.value = 0.5;
      filter.connect(gain);
      if (this.recordings.get(`mf-${keyOf(midi)}`) === 'failed') this.renderSynth(zone);
      if (synth) {
        const s = ctx.createBufferSource();
        s.buffer = synth;
        s.playbackRate.value = Math.pow(2, (midi - zone) / 12);
        s.connect(filter);
        s.start(t);
        src = s;
      } else {
        // Nothing loaded yet: a soft tone.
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

export const piano = new Piano();
