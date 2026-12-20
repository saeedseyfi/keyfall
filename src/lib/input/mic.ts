// Microphone input: runs the pitch detector on the live signal and sends what it hears
// to the input hub. Needs a page allowed to use the microphone: inside a frame that
// doesn't allow it, the state is 'blocked'.
import { audio } from '../audio/engine';
import { piano } from '../audio/piano';
import { input } from './hub';
import { PitchDetector } from './pitch';
import { policyAllows, refusedByFrame } from './policy';

export type MicState = 'off' | 'starting' | 'on' | 'denied' | 'blocked' | 'insecure' | 'unsupported' | 'error';

/** 'off' when the microphone can be asked for, else the reason it can't. */
function startingState(): MicState {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  return policyAllows('microphone') === false ? 'blocked' : 'off';
}

const FFT_SIZE = 8192;
/** About how long after a key is struck the detector reports it. */
const DETECTION_DELAY_MS = 95;
/** Keys the app itself played this recently are not taken for the player's. */
const ECHO_MS = 400;

class Microphone {
  state: MicState = startingState();
  /** Signal level, 0 to 1, for a meter. */
  level = 0;
  private listeners = new Set<() => void>();
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private detector: PitchDetector | null = null;
  private frame: Float32Array<ArrayBuffer> | null = null;
  private raf = 0;
  private expected: ReadonlySet<number> = new Set();
  private sensitivity = 0.5;

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Keys the player should be playing now; they are heard more readily. */
  setExpected(notes: Iterable<number>) {
    this.expected = new Set(notes);
  }

  /** 0 (strict) to 1 (eager). */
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
      this.source = ctx.createMediaStreamSource(stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = FFT_SIZE;
      this.source.connect(this.analyser);
      this.frame = new Float32Array(FFT_SIZE);
      this.detector = new PitchDetector({ sampleRate: ctx.sampleRate, fftSize: FFT_SIZE });
      this.detector.sensitivity = this.sensitivity;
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

  private loop = () => {
    if (!this.analyser || !this.detector || !this.frame) return;
    this.analyser.getFloatTimeDomainData(this.frame);
    let sum = 0;
    for (let i = this.frame.length - 2048; i < this.frame.length; i++) sum += this.frame[i] * this.frame[i];
    this.level = Math.min(1, Math.sqrt(sum / 2048) * 4);
    const now = performance.now();
    const { on, off } = this.detector.process(this.frame, this.expected, now);
    const at = now - DETECTION_DELAY_MS;
    for (const midi of off) input.noteOff(midi, 'mic', at);
    for (const midi of on) {
      if (piano.startedWithin(midi, ECHO_MS)) continue;
      input.noteOn(midi, 0.7, 'mic', at);
    }
    this.listeners.forEach((fn) => fn());
    this.raf = requestAnimationFrame(this.loop);
  };

  private teardown() {
    cancelAnimationFrame(this.raf);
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
