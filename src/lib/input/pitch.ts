// Note detection from microphone audio. For each frame (the latest fftSize samples):
// 1. Find the latest attack inside the frame and analyse only the audio after it, so a
//    new note is not smeared over its neighbours by the step at its start. An attack must
//    also rise clear of the room's background, learnt while no key sounds: a fixed level
//    would leave a quiet microphone deaf. Both are measured without the room's rumble,
//    which swells by itself and would hide soft keys pitched well above it.
// 2. Score every key by the energy at its partials, take the strongest, subtract its
//    partials (keeping any excess above a smooth envelope, which belongs to other
//    notes) and repeat. This iterative estimation removes octave and overtone ghosts.
// 3. A key goes down when it is picked in two frames in a row, after an attack that
//    made its score grow compared with the audio before it. Hands seldom strike together
//    to the millisecond, so attacks close to each other count as one: the first key would
//    otherwise be compared with itself when the second is struck, and be lost. A key that
//    already sounds goes down again only when it grew at the latest attack, or a new note
//    among its partials would strike it too. An attack counts once: no key goes down twice
//    at it, and none that is asked for only after another answered it, or a chord's
//    ringing would pass for the note that follows.
// 4. The keys of a chord asked for wait for more audio, as they can't be told from their
//    neighbours at once, and may go down for a while after the attack has left the frame,
//    when a low chord is clearest. One that lies on the first partials of another, an
//    octave above it for one, can't be told from them even then: it is taken as struck
//    with the rest of the chord, unless a key that isn't in it was struck too.
// 5. A key is reported as sure, so that it may count as a wrong note, only when it scored
//    clear of its threshold and close to the strongest key of its frame, has its
//    fundamental, and is not a partial of another key that is sounding or expected.
// 6. A clear key, far above what the room makes, is watched for a moment more (steady.ts):
//    one that holds its pitch is a key of the piano and nobody's voice.
// Pure: no Web Audio, so it is unit tested with synthetic tones and benchmarked on real
// recordings (bench/).
import { Comb, related, UNDERTONES } from './comb';
import { SpectrumAnalyzer } from './fft';
import { Steady, type Struck } from './steady';

/** Samples per analysis frame. */
export const FFT_SIZE = 8192;
/** About how long after a key is struck the detector reports it. */
export const DETECTION_DELAY_MS = 95;

const MAX_NOTES = 6;
const BLOCK = 256;
/** Shortest stretch after an attack worth analysing, and before one worth comparing with. */
const MIN_LENGTH = 2048;
const MIN_BEFORE = 1024;
const REFRACTORY_MS = 200;
/** How fast the room's background may rise, dB a second: it falls at once. */
const BACKGROUND_RISE_DB = 2;
/** For this long after a key, what rings on isn't taken for a background still unknown. */
const RING_MS = 1000;
const RELEASE_FRAMES = 4;
/** Strikes less than this apart are one: its keys belong together, and none is struck twice. */
const TOGETHER_MS = 100;
/** Frames in a row a key of a chord asked for must be picked to go down. */
const CHORD_FRAMES = 2;
/** How much an attack must raise a key's score to count as a press. */
const RISE = 1.6;
/** How far over the threshold for unexpected keys a key must score to be clear. */
const CLEAR = 8;
/** Least share of the score of the strongest key struck for one to be strong. */
const STRONG = 0.5;
/** The detector's settings that the microphone benchmark (bench/) tunes on real recordings. */
export interface DetectorTuning {
  /** Energy jump, after over before, that marks an attack. */
  onsetRatio: number;
  /** Least energy (mean square) of the audio after an attack, however quiet the room. */
  onsetFloor: number;
  /** How far the energy after an attack must rise over the room's background (mean squares); 0 for no such test. */
  onsetAbove: number;
  /** The frequency below which that test hears less and less, in Hz, to leave out the room's rumble. */
  rumbleHz: number;
  /** Least level (RMS) of the audio analysed for keys, at the middle sensitivity: the eager end lowers it 12 dB, the strict end raises it 12 dB. */
  levelGate: number;
  /** Look for attacks in the differentiated signal, where a new note stands out over held ones. */
  onsetEmphasis: boolean;
  /** Attacks up to this many samples before the latest belong with it, and keys at rest are compared with the audio before the first of them; 0 to take the latest alone. */
  attackSpread: number;
  /** How far ahead expected keys are ranked, how much lower their threshold is, and the least share of the strongest key's score they need. */
  expectedBoost: number;
  expectedEase: number;
  expectedShare: number;
  /** Samples after an attack that a key of a chord asked for needs before it goes down; 0 for no more than any other. */
  chordLength: number;
  /** An expected key isn't picked where one within a tone that isn't expected scores more than this many times as much; 0 for no such test. */
  neighbourEdge: number;
  /** Expected keys face the tests other keys do once an unexpected one is struck that scores this share of the strongest of them without their partials; 0 for never. */
  strangerShare: number;
  /** For how long after an attack a key of the chord asked for may go down, in ms, even once the attack has left the frame; 0 for no longer than any other. */
  lateMs: number;
  /** A key on the first partials of another of the chord asked for goes down with the rest, unless one that isn't in it was struck that scores this share of the strongest; 0 for never. */
  doubledShare: number;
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
  onsetAbove: 12,
  rumbleHz: 600,
  levelGate: 1e-4,
  onsetEmphasis: true,
  attackSpread: 4096,
  expectedBoost: 1.5,
  expectedEase: 0.6,
  expectedShare: 0.08,
  chordLength: 6144,
  neighbourEdge: 1,
  strangerShare: 0.5,
  lateMs: 330,
  doubledShare: 0.2,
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
  /** When each key in `on` was struck, in ms. */
  at: number[];
  off: number[];
  /** Keys in `on` heard clearly enough to count even when they were not expected. */
  sure: number[];
  /** Keys in `on` at least half as strong as the strongest struck with them: a key's partials seldom are. */
  strong: number[];
  /** Keys in `on` that stand far out from the room, as its noise seldom does. */
  clear: number[];
  /** Clear keys of a moment ago that have held their pitch since they were struck, as a piano's do and a voice's seldom. */
  held: Struck[];
}

interface Attack {
  /** When it was, in ms. */
  at: number;
  /** The scores before it, and how many samples they were taken over. */
  raw: Float32Array;
  length: number;
}

/** The value that a share of the values lie below. */
const quantile = (values: Float32Array, share: number) => Float32Array.from(values).sort()[Math.floor(share * values.length)];

export class PitchDetector {
  readonly lo: number;
  readonly hi: number;
  readonly fftSize: number;
  readonly tuning: DetectorTuning;
  /** 0 (strict) to 1 (eager). */
  sensitivity = 0.5;
  private fft: SpectrumAnalyzer;
  private steady: Steady;
  private comb: Comb;
  /** Audio needed after an attack before a key can go down: low keys need more to be told apart. */
  private minLength: number[];
  private mags: Float32Array;
  private before: Float32Array;
  private residual: Float32Array;
  private energy: Float32Array;
  /** Block energies attacks are looked for in. */
  private onsetEnergy: Float32Array;
  /** Block energies without the room's rumble. */
  private clearEnergy: Float32Array;
  /** How much of the last sample the filter that takes the rumble out keeps. */
  private keep: number;
  private raw: Float32Array;
  /** Scores before the attacks that belong together, and up to the latest of them. */
  private beforeRaw: Float32Array;
  private latestRaw: Float32Array;
  /** The attacks of the last moments, the oldest first. */
  private attacks: Attack[] = [];
  private sal: Float32Array;
  private floor: Float32Array;
  private active: Uint8Array;
  private absent: Uint8Array;
  private pending: Uint8Array;
  /** Frames in a row each key of the chord asked for has been picked without going down. */
  private waited: Uint8Array;
  /** When each key last went down, and the attack it went down at. */
  private lastOn: Float64Array;
  private struckAt: Float64Array;
  /** Whether each key was asked for in the last frame, and the last attack answered by the time it first was. */
  private asked: Uint8Array;
  private since: Float64Array;
  /** The last attack at which a key asked for went down. */
  private answered = -Infinity;
  /** When last picked: score over the threshold for unexpected keys, fundamental over upper partials, and score over the frame's strongest. */
  private margin: Float32Array;
  /** A share of the threshold for each key, below 1 where the player's piano needs it (the tuning in Options). */
  private factor: Float32Array;
  private fund: Float32Array;
  private share: Float32Array;
  private frames = 0;
  /** Whether the last frame began with digital silence, as a microphone's first ones do. */
  private opened = true;
  private readonly rate: number;
  /** The room's background without its rumble: the median block energy of quiet frames, quick to fall and slow to rise. */
  private background = 0;
  private lastT = 0;
  /** When a key last sounded. */
  private lastKey = -Infinity;

  constructor(opts: DetectorOptions) {
    this.lo = opts.lo ?? 36;
    this.hi = opts.hi ?? 96;
    this.fftSize = opts.fftSize ?? FFT_SIZE;
    this.tuning = { ...DEFAULT_TUNING, ...opts.tuning };
    this.rate = opts.sampleRate;
    this.fft = new SpectrumAnalyzer(this.fftSize);
    this.steady = new Steady(this.fft, opts.sampleRate);
    this.comb = new Comb(opts.sampleRate, this.fftSize, this.lo, this.hi);
    this.minLength = this.comb.keys.map((k) => (k.freq < 87 ? 2 * MIN_LENGTH : k.freq < 131 ? 1.5 * MIN_LENGTH : MIN_LENGTH));
    const { maxBin } = this.comb;
    const n = this.comb.keys.length;
    this.mags = new Float32Array(maxBin + 1);
    this.before = new Float32Array(maxBin + 1);
    this.residual = new Float32Array(maxBin + 1);
    this.energy = new Float32Array(this.fftSize / BLOCK);
    this.onsetEnergy = new Float32Array(this.fftSize / BLOCK);
    this.clearEnergy = new Float32Array(this.fftSize / BLOCK);
    this.keep = Math.exp((-2 * Math.PI * this.tuning.rumbleHz) / opts.sampleRate);
    this.raw = new Float32Array(n);
    this.beforeRaw = new Float32Array(n);
    this.latestRaw = new Float32Array(n);
    this.sal = new Float32Array(n);
    this.floor = new Float32Array(n);
    this.active = new Uint8Array(n);
    this.absent = new Uint8Array(n);
    this.pending = new Uint8Array(n);
    this.waited = new Uint8Array(n);
    this.lastOn = new Float64Array(n).fill(-1e9);
    this.struckAt = new Float64Array(n).fill(-1e9);
    this.asked = new Uint8Array(n);
    this.since = new Float64Array(n).fill(-1e9);
    this.margin = new Float32Array(n);
    this.factor = new Float32Array(n).fill(1);
    this.fund = new Float32Array(n);
    this.share = new Float32Array(n);
  }

  /** Eases the keys in `steps` (by MIDI number), one step taking a fifth off their threshold. */
  setEase(steps: Readonly<Record<string, number>>) {
    this.factor.fill(1);
    for (const [midi, n] of Object.entries(steps)) if (Number(midi) - this.lo >= 0 && Number(midi) - this.lo < this.factor.length) this.factor[Number(midi) - this.lo] = 0.8 ** n;
  }

  reset() {
    this.floor.fill(0);
    this.active.fill(0);
    this.absent.fill(0);
    this.pending.fill(0);
    this.waited.fill(0);
    this.lastOn.fill(-1e9);
    this.struckAt.fill(-1e9);
    this.asked.fill(0);
    this.since.fill(-1e9);
    this.answered = -Infinity;
    this.frames = 0;
    this.opened = true;
    this.background = 0;
    this.lastKey = -Infinity;
    this.attacks = [];
    this.steady.reset();
  }

  /**
   * Where the audio after the latest attack in the frame starts, and where the audio before
   * it and those that belong with it ends, or null if there is no attack. Compares two blocks
   * with the four before them, which is long enough that the waveform of a low note does not
   * pass for an attack.
   */
  private findAttack(frame: Float32Array): { start: number; before: number } | null {
    const e = this.energy;
    const d = this.onsetEnergy;
    const c = this.clearEnergy;
    const { onsetRatio, onsetFloor, onsetAbove, onsetEmphasis, attackSpread } = this.tuning;
    let clear = 0;
    for (let b = 0; b < e.length; b++) {
      let sum = 0;
      let diffs = 0;
      let clears = 0;
      for (let i = b * BLOCK; i < (b + 1) * BLOCK; i++) {
        const diff = i > 0 ? frame[i] - frame[i - 1] : 0;
        clear = this.keep * (clear + diff);
        sum += frame[i] * frame[i];
        diffs += diff * diff;
        clears += clear * clear;
      }
      e[b] = sum / BLOCK;
      d[b] = onsetEmphasis ? diffs / BLOCK : e[b];
      c[b] = clears / BLOCK;
    }
    let latest = -1;
    let first = -1;
    for (let b = d.length - 2; b >= 4; b--) {
      if (latest >= 0 && (latest - b) * BLOCK > attackSpread) break;
      const after = (d[b] + d[b + 1]) / 2;
      const before = (d[b - 1] + d[b - 2] + d[b - 3] + d[b - 4]) / 4;
      const attack =
        after > onsetRatio * before + (onsetEmphasis ? 0 : onsetFloor) && (e[b] + e[b + 1]) / 2 > onsetFloor && (c[b] + c[b + 1]) / 2 > onsetAbove * this.background;
      if (!attack) continue;
      if (latest < 0) latest = b;
      first = b;
    }
    if (latest < 0) return null;
    const start = (latest + 1) * BLOCK;
    const before = first * BLOCK;
    return { start, before: attackSpread > 0 && before >= MIN_BEFORE ? before : start };
  }

  /** Whether the sound from `start` on rises over what the frame begins with, up to `before`, as a key must over the room: its noise seldom does. */
  private standsOut(start: number, before: number): boolean {
    const after = this.clearEnergy.subarray(start / BLOCK);
    return after.reduce((sum, e) => sum + e, 0) / after.length > this.tuning.onsetAbove * quantile(this.clearEnergy.subarray(0, before / BLOCK), 0.5);
  }

  /** Remembers an attack at `at` with the scores before it, from the frame with the most audio before it, and forgets those long gone. */
  private remember(at: number, length: number, t: number) {
    const { attackSpread, lateMs } = this.tuning;
    const spread = (1000 * attackSpread) / this.rate;
    this.attacks = this.attacks.filter((a) => t - a.at < lateMs);
    const same = this.attacks.find((a) => Math.abs(at - a.at) < spread);
    if (!same) this.attacks.push({ at, length, raw: this.beforeRaw.slice() });
    else if (length > same.length) {
      same.length = length;
      same.raw.set(this.beforeRaw);
    }
  }

  /** Scores every key on the audio of `length` samples that ends at `end`, or on what there is of it; false when that is too little. */
  private scoreUpTo(frame: Float32Array, end: number, length: number, scores: Float32Array): boolean {
    const n = Math.min(length, end);
    if (n < MIN_BEFORE) return false;
    this.comb.setLength(n);
    this.fft.magnitudes(frame, end - n, end, this.before);
    this.comb.salience(this.before, scores);
    return true;
  }

  /** Learns the room's background from a frame with no attack in it and no key sounding. It is 0, for unknown, until there is one, and in digital silence. */
  private trackBackground(t: number, attacked: boolean) {
    const dt = Math.max(0, Math.min(1, (t - this.lastT) / 1000));
    this.lastT = t;
    const sounding = this.active.includes(1);
    if (sounding) this.lastKey = t;
    const unknown = this.background === 0;
    if (sounding || attacked || (unknown && t - this.lastKey < RING_MS)) return;
    const risen = unknown ? Infinity : this.background * Math.pow(10, (BACKGROUND_RISE_DB * dt) / 10);
    this.background = Math.min(quantile(this.clearEnergy, 0.5), risen);
  }

  /**
   * @param frame the latest fftSize samples
   * @param expected keys the player should be playing now; detected more eagerly
   * @param now time in ms (defaults to 60 frames a second)
   * @param chord those of the expected keys that are to be struck together
   */
  process(frame: Float32Array, expected?: ReadonlySet<number>, now?: number, chord?: ReadonlySet<number>): Detection {
    const n = this.comb.keys.length;
    const N = this.fftSize;
    const t = now ?? this.frames * (1000 / 60);
    this.frames++;
    const on: number[] = [];
    const at: number[] = [];
    const off: number[] = [];
    const sure: number[] = [];
    const strong: number[] = [];
    const clear: number[] = [];
    const held = this.steady.hear(frame, t);

    const attack = this.findAttack(frame);
    this.trackBackground(t, attack !== null);
    const start = attack?.start ?? 0;
    const length = N - start;
    // Too little of a new attack to analyse yet: leave every key as it is for now.
    if (length < MIN_LENGTH) return { on, at, off, sure, strong, clear, held };

    const fromRest = attack !== null && this.scoreUpTo(frame, attack.before, length, this.beforeRaw);
    const again = attack !== null && this.scoreUpTo(frame, start, length, this.latestRaw);
    const timeOf = (sample: number) => t - (1000 * (N - sample)) / this.rate;
    const [firstAt, latestAt] = attack ? [timeOf(attack.before), timeOf(start)] : [t, t];
    if (attack && fromRest && this.tuning.lateMs) this.remember(firstAt, Math.min(length, attack.before), t);
    this.comb.setLength(length);
    this.fft.magnitudes(frame, start, N, this.mags);
    this.comb.measure(this.mags, this.raw);
    let energy = 0;
    for (let b = start / BLOCK; b < this.energy.length; b++) energy += this.energy[b];
    const level = Math.sqrt((energy * BLOCK) / length);

    const grew = (i: number, before: Float32Array) => this.raw[i] > RISE * Math.max(before[i], 1e-9);
    // A key's floor starts at its first score. When the microphone starts, or out of digital
    // silence, that may be a note's own, which would hide it. So where a key has just been struck,
    // its floor is what it scored before, and until there is sound before it, and for as long as
    // it sounds or waits with its chord, what the keys that aren't played score.
    const opening = this.energy[0] === 0;
    const starts = opening || this.opened;
    this.opened = opening;
    const idle = starts ? quantile(this.raw, 0.25) : 0;
    const struck = starts && fromRest && this.standsOut(start, attack!.before);
    const first = (i: number): number => {
      if (opening || this.active[i] || this.waited[i]) return idle;
      return struck && grew(i, this.beforeRaw) ? Math.max(idle, this.beforeRaw[i]) : Infinity;
    };
    for (let i = 0; i < n; i++) {
      const s = this.raw[i];
      const f = this.floor[i];
      if (starts || f === 0) this.floor[i] = Math.min(s, first(i));
      else if (s < f) this.floor[i] = f * 0.85 + s * 0.15;
      else this.floor[i] = Math.min(s, f * 1.002);
    }

    for (let i = 0; i < n; i++) {
      const asked = expected?.has(this.comb.keys[i].midi) ? 1 : 0;
      if (asked && !this.asked[i]) this.since[i] = this.answered;
      this.asked[i] = asked;
    }
    /** Whether a key grew at the attack: from rest when it wasn't sounding, else at the latest one. */
    const rose = (i: number): boolean => (this.active[i] ? again && grew(i, this.latestRaw) : fromRest && grew(i, this.beforeRaw));
    /** Whether an attack may be key i's own: it is later than the key's last strike, and than what was answered before the key was asked for. */
    const own = (i: number, attackAt: number) => attackAt > this.struckAt[i] + TOGETHER_MS && (!this.asked[i] || attackAt > this.since[i] + TOGETHER_MS);

    // Take the strongest key that passes, cancel it, repeat.
    let selected = new Map<number, number>();
    const gate = this.tuning.levelGate * Math.pow(0.25, this.sensitivity * 2 - 1);
    if (level >= gate && this.frames > 3) {
      this.residual.set(this.mags);
      this.pickKeys(selected, expected);
      selected = this.standing(selected, rose, expected);
    }

    const { lateMs, chordLength } = this.tuning;
    /** Whether the keys of the chord asked for wait for more audio. */
    const waits = !!chord && chord.size > 1 && lateMs > 0 && chordLength > 0;
    const goDown = (i: number, attackAt: number, dated: number) => {
      this.active[i] = 1;
      this.pending[i] = 0;
      this.absent[i] = 0;
      this.lastOn[i] = t;
      this.struckAt[i] = attackAt;
      if (this.asked[i]) this.answered = Math.max(this.answered, attackAt);
      on.push(this.comb.keys[i].midi);
      at.push(dated);
    };
    const press = (i: number, attackAt: number, dated: number, loudest: number) => {
      const { midi } = this.comb.keys[i];
      goDown(i, attackAt, dated);
      if (this.isSure(i, selected, expected)) sure.push(midi);
      if (selected.get(i)! >= STRONG * loudest) strong.push(midi);
      if (this.margin[i] < CLEAR) return;
      clear.push(midi);
      this.steady.follow(midi, dated);
    };
    const loudestOf = (heard: (i: number) => boolean) => Math.max(0, ...[...selected].filter(([i]) => heard(i)).map(([, s]) => s));
    const loudest = loudestOf(rose);
    for (let i = 0; i < n; i++) {
      const midi = this.comb.keys[i].midi;
      const rising = rose(i) && own(i, this.active[i] ? latestAt : firstAt);
      if (selected.has(i)) {
        this.absent[i] = 0;
        if (!this.active[i]) {
          this.pending[i] = rising ? this.pending[i] + 1 : 0;
          const frames = expected?.has(midi) ? 2 : this.tuning.confirmFrames;
          if (this.pending[i] >= frames && length >= this.minLength[i] && !(waits && chord!.has(midi))) press(i, firstAt, t - DETECTION_DELAY_MS, loudest);
        } else if (rising && t - this.lastOn[i] > REFRACTORY_MS) {
          off.push(midi);
          press(i, latestAt, t - DETECTION_DELAY_MS, loudest);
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

    // The keys of a low chord are clearest just after their attack has left the frame, and until
    // then their beating can pass for attacks of its own. So for a while after each attack, a key
    // of the chord asked for that has not gone down is compared with what sounded before it.
    if (chord?.size) {
      const recent = this.attacks.filter((a) => t - a.at < lateMs);
      const attackOf = (i: number) => recent.find((a) => own(i, a.at) && grew(i, a.raw));
      const lately = (i: number) => rose(i) || recent.some((a) => grew(i, a.raw));
      let late = [...selected.keys()].filter((i) => !this.active[i] && chord.has(this.comb.keys[i].midi) && attackOf(i));
      if (late.length) {
        const standing = this.standing(selected, lately, expected);
        late = late.filter((i) => standing.has(i));
      }
      for (let i = 0; i < n; i++) this.waited[i] = late.includes(i) ? this.waited[i] + 1 : 0;
      for (const i of late) {
        if (this.waited[i] < CHORD_FRAMES || length < (waits ? chordLength : this.minLength[i])) continue;
        const { at: attackAt } = attackOf(i)!;
        press(i, attackAt, attackAt, loudestOf(lately));
      }
      if (!attack) {
        for (const [i, attackAt] of this.doubled(selected, lately, chord, t)) {
          if (this.active[i]) off.push(this.comb.keys[i].midi);
          goDown(i, attackAt, attackAt);
        }
      }
    }
    return { on, at, off, sure, strong, clear, held };
  }

  /**
   * The keys of a chord of three or more that weren't heard and lie an octave, a twelfth or two
   * octaves above one that was, with the attack it went down at, once all the others sound:
   * beside a third key they can't be told from that one's partials. None if a key was struck that isn't in the chord.
   */
  private doubled(selected: ReadonlyMap<number, number>, struck: (i: number) => boolean, chord: ReadonlySet<number>, t: number): [number, number][] {
    const { doubledShare, lateMs } = this.tuning;
    if (!doubledShare || chord.size < 3) return [];
    const keys = [...chord].map((m) => m - this.lo).filter((i) => i >= 0 && i < this.active.length);
    const missing = new Map<number, number>();
    for (const i of keys) {
      const under = keys.find((j) => UNDERTONES.includes(i - j) && this.active[j] && t - this.struckAt[j] < lateMs && this.struckAt[i] < this.struckAt[j] - TOGETHER_MS);
      if (under !== undefined) missing.set(i, this.struckAt[under]);
    }
    if (!missing.size || !keys.every((i) => missing.has(i) || this.active[i])) return [];
    return this.strangers(selected, struck, chord, doubledShare).length ? [] : [...missing];
  }

  /**
   * What is left of the keys selected beside those struck that weren't asked for. Keys asked for
   * pass on less. Where another key was struck too, what they passed on may be its partials, so
   * then they must stand up to the tests any other key has to pass.
   */
  private standing(selected: Map<number, number>, struck: (i: number) => boolean, expected?: ReadonlySet<number>): Map<number, number> {
    const strangers = this.strangers(selected, struck, expected);
    if (!strangers.length) return selected;
    const out = new Map<number, number>();
    this.residual.set(this.mags);
    for (const [j, s] of strangers) {
      this.mark(j, s, strangers[0][1]);
      out.set(j, s);
      this.comb.cancel(j, this.residual, this.mags);
    }
    this.pickKeys(out);
    return out;
  }

  /** Notes how clearly key i was picked, with its score and that of the strongest key of the frame. */
  private mark(i: number, s: number, first: number) {
    const [fundamental, upper] = this.build(i);
    this.margin[i] = s / (this.threshold * this.factor[i] * Math.max(this.floor[i], 1e-9));
    this.fund[i] = fundamental / Math.max(upper, 1e-12);
    this.share[i] = s / first;
  }

  /** Heights of key i's fundamental and of the strongest of its next three partials in what is left. */
  private build(i: number): [number, number] {
    const c = this.comb.keys[i];
    const height = (h: number) => this.comb.contrast(this.residual, c, h);
    return [height(1), Math.max(height(2), height(3), height(4))];
  }

  private get threshold(): number {
    return 9 - 5 * this.sensitivity;
  }

  /** Takes the strongest key that passes out of what is left, and repeats, adding to those taken already. Keys asked for pass on less. */
  private pickKeys(selected: Map<number, number>, expected?: ReadonlySet<number>) {
    const { expectedBoost, expectedEase, expectedShare, neighbourEdge } = this.tuning;
    const tOn = this.threshold;
    let first = Math.max(0, ...selected.values());
    const asked = (i: number) => expected?.has(this.comb.keys[i].midi) ?? false;
    /** The least score key i goes down at, or stays down. */
    const least = (i: number) => (this.active[i] ? 0.4 * tOn : asked(i) ? expectedEase * tOn : tOn) * this.factor[i] * Math.max(this.floor[i], 1e-9);
    // Keys the player is expected to play are tried first among similar scores.
    const rank = (scores: Float32Array, i: number) => scores[i] * (asked(i) ? expectedBoost : 1);
    if (!selected.size) {
      // Where the strongest key of all scores no more than it does in the room's noise, so do the others.
      let top = 0;
      for (let i = 1; i < this.raw.length; i++) if (rank(this.raw, i) > rank(this.raw, top)) top = i;
      if (this.raw[top] < least(top)) return;
    }
    const beside = (i: number) => [i - 2, i - 1, i + 1, i + 2].filter((j) => j >= 0 && j < this.sal.length);
    /** 1: take it, 0: skip it and look further down, -1: stop looking. */
    const judge = (i: number, s: number): number => {
      const isExpected = asked(i);
      if (s < least(i)) return first === 0 ? -1 : 0;
      // A key asked for takes no preference over the keys right beside it: one of those may have been struck instead.
      if (isExpected && neighbourEdge && beside(i).some((j) => !asked(j) && !selected.has(j) && this.sal[j] > neighbourEdge * s)) return 0;
      // A key whose fundamental is missing is most likely made of other notes' partials.
      const [fundamental, upper] = this.build(i);
      if (!isExpected && fundamental < 0.1 * upper) return 0;
      if (first === 0) return 1;
      if (s < (isExpected ? expectedShare : 0.25) * first) return 0;
      if (isExpected || this.active[i]) return 1;
      // Overtones of a stronger note lose most of their score once it is cancelled.
      if (s < 0.35 * this.raw[i]) return 0;
      // So do the edges of a stronger neighbour's peaks.
      for (const [j, sj] of selected) {
        if (Math.abs(this.comb.keys[j].midi - this.comb.keys[i].midi) <= 2 && s < 0.5 * sj) return 0;
      }
      return 1;
    };
    const order: number[] = [];
    while (selected.size < MAX_NOTES) {
      this.comb.salience(this.residual, this.sal, true);
      order.length = 0;
      for (let i = 0; i < this.sal.length; i++) if (!selected.has(i)) order.push(i);
      order.sort((a, b) => rank(this.sal, b) - rank(this.sal, a));
      let pick = -1;
      for (const i of order) {
        if (rank(this.sal, i) < Math.min(0.08, expectedShare * expectedBoost) * first) break;
        const verdict = judge(i, this.sal[i]);
        if (verdict < 0) break;
        if (verdict > 0) {
          pick = i;
          break;
        }
      }
      if (pick < 0) break;
      const s = this.sal[pick];
      if (first === 0) first = s;
      this.mark(pick, s, first);
      selected.set(pick, s);
      this.comb.cancel(pick, this.residual, this.mags);
    }
  }

  /** Keys struck that weren't asked for, strongest first: what is left without the keys asked for still makes one as strong as those. */
  private strangers(selected: ReadonlyMap<number, number>, struck: (i: number) => boolean, expected?: ReadonlySet<number>, share = this.tuning.strangerShare): [number, number][] {
    const asked = [...selected].filter(([i]) => expected?.has(this.comb.keys[i].midi));
    if (!asked.length || !share) return [];
    const most = share * Math.max(...asked.map(([, s]) => s));
    this.residual.set(this.mags);
    for (const [i] of asked) this.comb.cancel(i, this.residual, this.mags);
    const out: [number, number][] = [];
    while (out.length < MAX_NOTES) {
      this.comb.salience(this.residual, this.sal, true);
      let best = -1;
      for (let i = 0; i < this.sal.length; i++) {
        if (expected!.has(this.comb.keys[i].midi) || out.some(([j]) => j === i)) continue;
        if (this.sal[i] > most && (best < 0 || this.sal[i] > this.sal[best])) best = i;
      }
      if (best < 0 || !struck(best) || this.sal[best] < this.threshold * this.factor[best] * Math.max(this.floor[best], 1e-9)) break;
      const [fundamental, upper] = this.build(best);
      if (fundamental < 0.1 * upper) break;
      out.push([best, this.sal[best]]);
      this.comb.cancel(best, this.residual, this.mags);
    }
    return out;
  }

  /** Whether key i scored clear of its threshold and near the frame's strongest, has its fundamental, and is no partial of a key sounding or expected. */
  private isSure(i: number, selected: ReadonlyMap<number, number>, expected?: ReadonlySet<number>): boolean {
    const { sureMargin, sureFundamental, sureShare } = this.tuning;
    if (this.margin[i] < sureMargin || this.fund[i] < sureFundamental || this.share[i] < sureShare) return false;
    const midi = this.comb.keys[i].midi;
    for (let j = 0; j < this.comb.keys.length; j++) {
      if (j !== i && (this.active[j] || selected.has(j)) && related(midi, this.comb.keys[j].midi)) return false;
    }
    if (expected) for (const e of expected) if (related(midi, e)) return false;
    return true;
  }
}
