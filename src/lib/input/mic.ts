// Microphone input: runs the pitch detector on the live signal and sends what it hears
// to the input hub. Needs a page allowed to use the microphone: inside a frame that
// doesn't allow it, the state is 'blocked'.
import { audio } from '../audio/engine';
import { Tape } from '../audio/tape';
import { CUT } from '../audio/ticks';
import { input } from './hub';
import { DETECTION_DELAY_MS, FFT_SIZE, PitchDetector } from './pitch';
import { policyAllows, refusedByFrame } from './policy';

export type MicState = 'off' | 'starting' | 'on' | 'denied' | 'blocked' | 'insecure' | 'unsupported' | 'error';

/** 'off' when the microphone can be asked for, else the reason it can't. */
function startingState(): MicState {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  return policyAllows('microphone') === false ? 'blocked' : 'off';
}

/** Keys the app itself played this recently are not taken for the player's. */
const ECHO_MS = 400;
/** The meter's empty and full ends, dB full scale. */
const METER_FLOOR_DB = -80;
const METER_TOP_DB = -20;

/** The live signal without the metronome's ticks. */
function cutTicks(source: AudioNode): AudioNode {
  return CUT.reduce<AudioNode>((from, { type, hz, q }) => {
    const filter = source.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    // A lowpass takes its quality in decibels, a notch as it is.
    filter.Q.value = type === 'lowpass' ? 20 * Math.log10(q) : q;
    from.connect(filter);
    return filter;
  }, source);
}

class Microphone {
  state: MicState = startingState();
  /** Signal level, 0 to 1 on a decibel scale, for a meter. */
  level = 0;
  private listeners = new Set<() => void>();
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private detector: PitchDetector | null = null;
  private frame: Float32Array<ArrayBuffer> | null = null;
  private raf = 0;
  private expected: ReadonlySet<number> = new Set();
  private chord: ReadonlySet<number> | undefined;
  private sensitivity = 0.5;
  private ease: Record<string, number> = {};
  /** Records what the microphone hears, for reading a take and listening back to it. */
  readonly tape = new Tape();
  /** Reports the keys the app plays itself too, for the sound check. */
  hearsApp = false;

  /** What it hears, for the sound of a film, while it listens. */
  get track(): MediaStreamTrack | null {
    return this.stream?.getAudioTracks()[0] ?? null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Keys the player should be playing now, which are heard more readily, and those of them to be struck together. */
  setExpected(notes: Iterable<number>, chord?: Iterable<number>) {
    this.expected = new Set(notes);
    this.chord = chord && new Set(chord);
  }

  /** 0 (strict) to 1 (eager). */
  setEase(ease: Record<string, number>) {
    this.ease = ease;
    this.detector?.setEase(ease);
  }

  setSensitivity(value: number) {
    this.sensitivity = value;
    if (this.detector) this.detector.sensitivity = value;
  }

  async start() {
    if (this.state === 'on' || this.state === 'starting') return;
    const allowed = startingState();
    if (allowed !== 'off') {
      this.setState(allowed);
      return;
    }
    this.setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const ctx = audio.ensure();
      this.stream = stream;
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (this.stream === stream) this.pickUp();
      });
      document.addEventListener('visibilitychange', this.pickUp);
      this.source = ctx.createMediaStreamSource(stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = FFT_SIZE;
      cutTicks(this.source).connect(this.analyser);
      this.tape.attach(ctx, this.source);
      this.frame = new Float32Array(FFT_SIZE);
      this.detector = new PitchDetector({ sampleRate: ctx.sampleRate, fftSize: FFT_SIZE });
      this.detector.sensitivity = this.sensitivity;
      this.detector.setEase(this.ease);
      this.setState('on');
      this.loop();
    } catch (err) {
      this.teardown();
      const name = err instanceof DOMException ? err.name : '';
      const refused = name === 'NotAllowedError' || name === 'SecurityError';
      this.setState(refused ? (refusedByFrame('microphone') ? 'blocked' : 'denied') : 'error');
    }
  }

  stop() {
    this.teardown();
    this.setState('off');
  }

  /** Listens again after something else, such as a call or the lock screen, took the microphone away. */
  private pickUp = () => {
    if (!this.stream || document.visibilityState !== 'visible') return;
    audio.ensure();
    if (this.track?.readyState !== 'ended') return;
    this.stop();
    void this.start();
  };

  private loop = () => {
    if (!this.analyser || !this.detector || !this.frame) return;
    this.analyser.getFloatTimeDomainData(this.frame);
    let sum = 0;
    for (let i = this.frame.length - 2048; i < this.frame.length; i++) sum += this.frame[i] * this.frame[i];
    const db = 10 * Math.log10(sum / 2048 + 1e-12);
    this.level = Math.min(1, Math.max(0, (db - METER_FLOOR_DB) / (METER_TOP_DB - METER_FLOOR_DB)));
    const now = performance.now();
    // The app's own keys are expected too, or the detector would take them for wrong ones of the player's.
    const own = this.hearsApp ? [] : audio.soundedWithin(ECHO_MS);
    const { on, at, off, sure, strong, clear, held } = this.detector.process(this.frame, own.length ? new Set([...this.expected, ...own]) : this.expected, now, this.chord);
    for (const midi of off) input.noteOff(midi, 'mic', now - DETECTION_DELAY_MS);
    on.forEach((midi, i) => {
      if (own.includes(midi)) return;
      input.noteOn(midi, 0.7, 'mic', at[i], { sure: sure.includes(midi), strong: strong.includes(midi), clear: clear.includes(midi) });
    });
    for (const { midi, at: time } of held) if (!own.includes(midi)) input.press({ midi, source: 'mic', time });
    this.listeners.forEach((fn) => fn());
    this.raf = requestAnimationFrame(this.loop);
  };

  private teardown() {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.pickUp);
    this.tape.detach();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source?.disconnect();
    this.stream = null;
    this.source = null;
    this.analyser = null;
    this.detector = null;
    this.frame = null;
    this.level = 0;
    input.releaseAll('mic');
  }

  private setState(state: MicState) {
    this.state = state;
    this.listeners.forEach((fn) => fn());
  }
}

export const mic = new Microphone();
