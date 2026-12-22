// Shared AudioContext and master bus: voices -> bus -> compressor -> master -> speakers,
// with a send from the bus into a generated room reverb.

/** How long the app remembers that it sounded a key. */
const FORGET_MS = 2000;

class AudioEngine {
  ctx: AudioContext | null = null;
  bus!: GainNode;
  private master!: GainNode;
  private reverbSend!: GainNode;
  private volume = 0.8;
  private reverbOn = true;
  /** When the app sounds each key, in performance.now() time, newest last. */
  private sounded = new Map<number, number[]>();
  private listeners = new Set<() => void>();

  /** Calls back when sound may start, or no longer may. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Creates the context on first use, and wakes it where something, such as a call, stopped it. Call from a user gesture so it may start. */
  ensure(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    ctx.addEventListener('statechange', () => this.listeners.forEach((fn) => fn()));

    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(this.master);

    this.bus = ctx.createGain();
    this.bus.gain.value = 0.9;
    this.bus.connect(comp);

    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(ctx, 2.2);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = this.reverbOn ? 0.22 : 0;
    this.bus.connect(this.reverbSend);
    this.reverbSend.connect(reverb);
    reverb.connect(comp);

    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx;
  }

  get now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** Whether sound may start: browsers ask for a tap, or the microphone in use, first. */
  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Notes that the app sounds a key at audio time `when`. */
  sounds(midi: number, when: number) {
    if (!this.ctx) return;
    const now = performance.now();
    const times = (this.sounded.get(midi) ?? []).filter((t) => t > now - FORGET_MS);
    times.push(now + (when - this.ctx.currentTime) * 1000);
    this.sounded.set(midi, times);
  }

  /** The keys the app sounded within the last `ms`, so that a microphone could be hearing them. */
  soundedWithin(ms: number): number[] {
    const now = performance.now();
    return [...this.sounded].filter(([, times]) => times.some((t) => now - t > -50 && now - t < ms)).map(([midi]) => midi);
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  setReverb(on: boolean) {
    this.reverbOn = on;
    if (this.ctx) this.reverbSend.gain.setTargetAtTime(on ? 0.22 : 0, this.ctx.currentTime, 0.05);
  }
}

/** Stereo noise with an exponential tail: a small, warm room. */
function makeImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(seconds * rate);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      const env = Math.exp(-t * 3.2) * (t < 0.012 ? t / 0.012 : 1);
      // Gentle low-pass so the tail is darker than the attack.
      const white = Math.random() * 2 - 1;
      const k = 0.35 + 0.5 * Math.exp(-t * 2);
      lp += k * (white - lp);
      data[i] = lp * env;
    }
  }
  return buf;
}

export const audio = new AudioEngine();
