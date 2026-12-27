// Microphone benchmark: runs Keyfall's pitch detector and practice rules on real piano
// recordings and scores what a player would be told. bench/README.md has the method.
import { readFileSync } from 'node:fs';
import { UNITS } from '../src/content/course';
import { SONGS } from '../src/content/songs';
import { withoutTicks } from '../src/lib/audio/ticks';
import { DETECTION_DELAY_MS, FFT_SIZE, PitchDetector, type DetectorTuning } from '../src/lib/input/pitch';
import { scoreOf as parseSong } from '../src/lib/music/parse';
import type { Hand, Score, ScoreNote, SongDef } from '../src/lib/music/score';
import { spellMidi } from '../src/lib/music/theory';
import { MIC_DELAY_MS, MIC_REACH, micAccepts, micExpected, pendingUserNotes, type MicExpected } from '../src/lib/practice/listening';
import { HIT, PracticeSession, WINDOWS, type Judgement } from '../src/lib/practice/session';

const DATA = new URL('./data/', import.meta.url);
/** The detector's range. */
const LO = 36;
const HI = 96;
/** Notes this close to the end of a clip can't be heard in time, so they are not scored. */
const TAIL = 0.5;
/** Keys struck this close together, in seconds, are written as one chord. */
const CHORD_S = 0.03;

export type Tuning = Partial<DetectorTuning> & {
  sensitivity?: number;
  /** The practice screen's microphone rule before this benchmark: any key due within 0.35 s is judged. */
  legacyAccept?: boolean;
  /** The session's input delay in play mode; MIC_DELAY_MS, as on the practice screen, when unset. */
  inputDelayMs?: number;
  /** How far from the player's notes a sure key counts as a wrong note; MIC_REACH when unset. */
  micReach?: number;
};

/** Earlier versions of Keyfall's detector and microphone rules, for comparison. */
export const PRESETS: Record<string, Tuning> = {
  /** Before the benchmark. */
  baseline: {
    onsetRatio: 2,
    onsetFloor: 1e-5,
    onsetAbove: 0,
    levelGate: 0.0015,
    inputDelayMs: 0,
    micReach: Infinity,
    onsetEmphasis: false,
    attackSpread: 0,
    expectedBoost: 1.5,
    expectedEase: 0.6,
    expectedShare: 0.08,
    strangerShare: 0,
    lateMs: 0,
    chordLength: 0,
    neighbourEdge: 0,
    doubledShare: 0,
    confirmFrames: 2,
    sureMargin: Infinity,
    sureFundamental: 0.1,
    sureShare: 0,
    sensitivity: 0.5,
    legacyAccept: true,
  },
  /** As the first benchmark tuned them: fixed loudness floors, each attack on its own, a note missed before the microphone's report of it could arrive, and any sure key judged. */
  v1: {
    attackSpread: 0,
    onsetFloor: 1e-5,
    onsetAbove: 0,
    levelGate: 0.0015,
    strangerShare: 0,
    lateMs: 0,
    chordLength: 0,
    neighbourEdge: 0,
    doubledShare: 0,
    inputDelayMs: 0,
    micReach: Infinity,
  },
};

export interface Condition {
  name: string;
  /** Room noise added this many dB below the music; Infinity for none. */
  snr: number;
  /** Then everything made this many dB quieter, as heard from further away; 0 when unset. */
  gain?: number;
}

export const CONDITIONS: Condition[] = [
  { name: 'clean', snr: Infinity },
  { name: 'quiet room', snr: 30 },
  { name: 'noisy room', snr: 15 },
  { name: 'far', snr: 30, gain: -20 },
];

/**
 * Recordings that tune the detector, and the held-out ones it is judged on: the MAESTRO
 * validation and test splits, the Iowa notes of even and odd keys, and Keyfall's songs
 * at even and odd places in the list.
 */
export type Set = 'tune' | 'test';

export type Task =
  | { kind: 'maestro'; id: string; condition: Condition }
  | { kind: 'song'; id: string; condition: Condition }
  | { kind: 'iowa'; dyn: 'pp' | 'mf' | 'ff'; condition: Condition; set: Set }
  | { kind: 'silence'; level: number; set: Set };

/** Levels of the room noise played alone, dB full scale: a quiet room and a noisy one, at a phone's microphone. */
export const SILENCE_LEVELS = [-75, -45];

// Audio ----------------------------------------------------------------------------

export function readWav(name: string): { rate: number; samples: Float32Array } {
  const buf = readFileSync(new URL(name, DATA));
  const rate = buf.readUInt32LE(24);
  const n = buf.readUInt32LE(40) / 2;
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = buf.readInt16LE(44 + i * 2) / 32768;
  return { rate, samples };
}

let noise: { rate: number; samples: Float32Array } | null = null;

function power(x: Float32Array, from = 0, to = x.length): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] * x[i];
  return sum / Math.max(1, to - from);
}

/** `x` with living-room noise added `snr` dB below the power of x[from, to), starting `offset` seconds into the noise. */
export function withNoise(x: Float32Array, rate: number, snr: number, offset: number, from = 0, to = x.length): Float32Array {
  if (!Number.isFinite(snr)) return x;
  noise ??= readWav('demand-living.wav');
  const src = noise.samples;
  const room = new Float32Array(x.length);
  const step = noise.rate / rate;
  let pos = (offset * noise.rate) % src.length;
  for (let i = 0; i < x.length; i++, pos += step) {
    const k = Math.floor(pos);
    const a = src[k % src.length];
    room[i] = a + (src[(k + 1) % src.length] - a) * (pos - k);
  }
  const gain = Math.sqrt(power(x, from, to) / Math.pow(10, snr / 10) / Math.max(1e-12, power(room)));
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] + room[i] * gain;
  return out;
}

/** `x` made `db` dB louder (quieter when negative). */
export function scaled(x: Float32Array, db = 0): Float32Array {
  if (db === 0) return x;
  const g = Math.pow(10, db / 20);
  return x.map((v) => v * g);
}

interface Heard {
  midi: number;
  /** When the app says the key was struck. */
  at: number;
  /** The frame's time. */
  frame: number;
  sure: boolean;
  strong: boolean;
}

/** What the detector is told to expect: the keys, and those of them that belong to one chord. */
type Expected = Partial<MicExpected>;

/** Runs the detector as the app does: the latest FFT_SIZE samples with the metronome's ticks cut away, 60 times a second. */
export function listen(
  signal: Float32Array,
  rate: number,
  tuning: Tuning,
  expected: (now: number) => Expected,
  heard: (h: Heard) => void,
) {
  const { sensitivity = 0.5, legacyAccept: _legacy, inputDelayMs: _delay, micReach: _reach, ...rest } = tuning;
  const det = new PitchDetector({ sampleRate: rate, fftSize: FFT_SIZE, tuning: rest });
  det.sensitivity = sensitivity;
  const x = withoutTicks(signal, rate);
  const hop = Math.round(rate / 60);
  for (let end = FFT_SIZE; end <= x.length; end += hop) {
    const now = end / rate;
    const { keys, chord } = expected(now);
    const r = det.process(x.subarray(end - FFT_SIZE, end), new Set(keys), now * 1000, new Set(chord));
    r.on.forEach((midi, i) => heard({ midi, at: r.at[i] / 1000, frame: now, sure: r.sure.includes(midi), strong: r.strong.includes(midi) }));
  }
}

// MAESTRO: real performances against the practice session -------------------------

export interface Note {
  midi: number;
  on: number;
  off: number;
  velocity: number;
}

export interface Piece {
  composer: string;
  title: string;
  year: number;
  rate: number;
  notes: Note[];
}

/** Uniform random numbers in (0, 1), the same for the same seed. */
export function random(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/**
 * A score of the performance at 120 bpm (a beat is half a second); keys outside the
 * detector's range go to the other hand. With `late`, every note is written that many
 * seconds before it was played.
 */
function scoreOf(notes: Note[], opts: { snap: number; wrong: number; seed: number; late?: number }) {
  const rand = random(opts.seed);
  const sorted = notes.slice().sort((a, b) => a.on - b.on || a.midi - b.midi);
  // Chords: a performance spreads them over a few milliseconds, a score does not.
  const starts: number[] = [];
  let cluster = -Infinity;
  for (const n of sorted) {
    if (n.on - cluster > opts.snap) cluster = n.on;
    starts.push(cluster);
  }
  const items = sorted.map((n, i) => ({ written: n.midi, played: n.midi, on: starts[i], off: Math.max(n.off, starts[i] + 0.05) }));
  // Wrong notes: the score asks for a key a semitone or a tone away from the one played.
  for (const it of items) {
    if (it.played < LO || it.played > HI || rand() >= opts.wrong) continue;
    const shift = (rand() < 0.5 ? -1 : 1) * (rand() < 0.5 ? 1 : 2);
    const w = it.played + shift;
    const clash = items.some((o) => o !== it && Math.abs(o.on - it.on) < 0.05 && (o.played === w || o.written === w));
    if (w >= LO && w <= HI && !clash) it.written = w;
  }
  items.sort((a, b) => a.on - b.on || a.written - b.written);
  const scoreNotes: ScoreNote[] = items.map((it, id) => ({
    id,
    midi: it.written,
    spelling: spellMidi(it.written),
    start: (it.on - (opts.late ?? 0)) * 2,
    dur: (it.off - it.on) * 2,
    hand: (it.played >= LO && it.played <= HI ? 'R' : 'L') as Hand,
    voice: 0,
  }));
  const end = Math.max(4, ...scoreNotes.map((n) => n.start + n.dur));
  const bars = Math.ceil(end / 4);
  const score: Score = {
    notes: scoreNotes,
    rests: [],
    measures: Array.from({ length: bars }, (_, i) => ({ index: i, number: i + 1, start: i * 4, length: 4 })),
    time: [4, 4],
    keyFifths: 0,
    bpm: 120,
    pickup: 0,
    measureBeats: 4,
    length: bars * 4,
    hands: ['R', 'L'],
    voices: { R: 1, L: 1 },
    range: [Math.min(...items.map((i) => i.written)), Math.max(...items.map((i) => i.written))],
    marks: [],
  };
  return { score, items };
}

export interface ModeResult {
  /** Notes played as written, and how many of them the session credited. */
  correct: number;
  credited: number;
  /** Notes credited before they were struck: the ringing of others passed for them. */
  early: number;
  /** Signed timing errors of credited notes, ms (play mode). */
  offsets: number[];
  /** Notes played wrong: credited anyway, or caught as a wrong note. */
  wrongPlayed: number;
  wrongCredited: number;
  wrongCaught: number;
  /** Wrong notes the session counted although the player played the right one. */
  falseWrong: number;
  /** What those were (see FALSE_KINDS). */
  falseKinds: Record<FalseKind, number>;
  /** What judging every heard key would give: wrong notes caught and false ones. */
  naiveCaught: number;
  naiveFalse: number;
  minutes: number;
  /** Chords of three keys or more played as written, and how many of them had every key credited. */
  chords: number;
  chordsWhole: number;
  /** The same by how busy the music is around each note: onsets a second, over two seconds. */
  bins: Record<string, Bin>;
}

/**
 * A false wrong note was a key played within a second of it: heard again after it was
 * credited, or heard too late or too early to be credited. Otherwise it was a key no one
 * played, at a partial of a recent note (12, 19, 24, 28 or 31 semitones away), beside one
 * (1 or 2 semitones away), or elsewhere.
 */
export const FALSE_KINDS = ['again', 'late', 'early', 'partial', 'beside', 'other'] as const;
export type FalseKind = (typeof FALSE_KINDS)[number];

interface Bin {
  correct: number;
  credited: number;
  falseWrong: number;
  minutes: number;
}

/** Onsets a second, counted over two seconds; the first is the sparse end, close to a beginner's pieces. */
export const BINS: [number, number, string][] = [
  [0, 3, 'up to 3'],
  [3, 6, '3 to 6'],
  [6, 10, '6 to 10'],
  [10, Infinity, 'over 10'],
];

const binOf = (density: number) => BINS.find(([lo, hi]) => density > lo - 1e-9 && density <= hi)?.[2] ?? BINS[BINS.length - 1][2];

function emptyResult(): ModeResult {
  return {
    correct: 0,
    credited: 0,
    early: 0,
    offsets: [],
    wrongPlayed: 0,
    wrongCredited: 0,
    wrongCaught: 0,
    falseWrong: 0,
    falseKinds: Object.fromEntries(FALSE_KINDS.map((k) => [k, 0])) as Record<FalseKind, number>,
    naiveCaught: 0,
    naiveFalse: 0,
    minutes: 0,
    chords: 0,
    chordsWhole: 0,
    bins: Object.fromEntries(BINS.map(([, , name]) => [name, { correct: 0, credited: 0, falseWrong: 0, minutes: 0 }])),
  };
}

/** Onsets a second around time t, over two seconds. */
function densityOf(notes: Note[]): (t: number) => number {
  const ons = notes.map((n) => n.on).sort((a, b) => a - b);
  const below = (t: number) => {
    let lo = 0;
    let hi = ons.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ons[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (t) => (below(t + 1) - below(t - 1)) / 2;
}

/** The microphone rule in use: the app's, or the one it had before the benchmark. */
function accepts(session: PracticeSession, h: Heard, tuning: Tuning): boolean {
  if (!tuning.legacyAccept) return micAccepts(session, h.midi, h.sure, h.at * 1000, tuning.micReach ?? MIC_REACH);
  const step = session.currentStep();
  if (step) return step.ids.some((id) => session.score.notes[id].midi === h.midi && !session.stepHit.has(id));
  const win = Math.max(0.4, 0.35 * session.beatsPerSecond);
  return pendingUserNotes(session, session.pos - win, session.pos + win).some((n) => n.midi === h.midi);
}

/** A judgement, when the app says its key was struck, and the time of the frame that said so. */
interface Judged {
  j: Judgement;
  at: number;
  frame: number;
}

function playMode(piece: Piece, x: Float32Array, tuning: Tuning, seed: number, late = 0): ModeResult {
  const duration = x.length / piece.rate;
  const { score, items } = scoreOf(piece.notes, { snap: CHORD_S, wrong: 0.1, seed, late });
  const inputDelayMs = tuning.inputDelayMs ?? MIC_DELAY_MS;
  const session = new PracticeSession(score, { mode: 'play', hands: 'R', countIn: false, accompany: false, latencyMs: 0, inputDelayMs });
  const judged: Judged[] = [];
  let at = 0;
  let frame = 0;
  session.onJudgement((j) => judged.push({ j, at, frame }));
  session.play(0);
  let clock = 0;
  const advance = (t: number) => {
    while (clock < t - 1e-9) {
      clock = Math.min(t, clock + 0.05);
      session.update(clock * 1000);
    }
  };
  const unexpected: Heard[] = [];
  listen(
    x,
    piece.rate,
    tuning,
    (now) => {
      advance(now);
      return micExpected(session);
    },
    (h) => {
      ({ at, frame } = h);
      if (accepts(session, h, tuning)) session.noteOn(h.midi, h.at * 1000);
      else unexpected.push(h);
    },
  );
  advance(duration + 1);
  return tally(items, judged, unexpected, duration, densityOf(piece.notes), (id) => session.status[id] === HIT);
}

function waitMode(piece: Piece, x: Float32Array, tuning: Tuning, seed: number): ModeResult {
  const duration = x.length / piece.rate;
  const { score, items } = scoreOf(piece.notes, { snap: CHORD_S, wrong: 0.1, seed });
  const session = new PracticeSession(score, { mode: 'wait', hands: 'R', accompany: false });
  const judged: Judged[] = [];
  let at = 0;
  let frame = 0;
  session.onJudgement((j) => judged.push({ j, at, frame }));
  // The recording does not wait for the detector, as the app would: once the next chord
  // is about to sound, the player has moved on. A later detection of a chord given up
  // on stands for what the app, waiting, would have judged.
  const givenUp: { id: number; done: boolean }[] = [];
  const credited = new Set<number>();
  const unexpected: Heard[] = [];
  listen(
    x,
    piece.rate,
    tuning,
    (now) => {
      for (;;) {
        const step = session.steps[session.stepIdx];
        if (!step) break;
        const next = session.steps[session.stepIdx + 1];
        if (now < (next ? next.time / 2 - 0.02 : step.time / 2 + 1)) break;
        for (const id of step.ids) if (!session.stepHit.has(id)) givenUp.push({ id, done: false });
        session.stepIdx++;
        session.stepHit.clear();
      }
      // The app hears each note a little late and goes on from there, so its transport runs that far behind.
      session.pos = Math.max(session.pos, Math.min(session.holdPoint(), (now - DETECTION_DELAY_MS / 1000) * 2));
      return micExpected(session);
    },
    (h) => {
      ({ at, frame } = h);
      const late = givenUp.find((g) => !g.done && items[g.id].played === h.midi && h.at - items[g.id].on < 0.6 && h.at > items[g.id].on - 0.1);
      if (late) {
        late.done = true;
        const it = items[late.id];
        if (it.played === it.written) credited.add(late.id);
        else if (h.sure) judged.push({ j: { kind: 'wrong', midi: h.midi }, at, frame });
        else unexpected.push(h);
        return;
      }
      if (accepts(session, h, tuning)) session.noteOn(h.midi, h.at * 1000);
      else unexpected.push(h);
    },
  );
  return tally(items, judged, unexpected, duration, densityOf(piece.notes), (id) => session.status[id] === HIT || credited.has(id));
}

function tally(
  items: { written: number; played: number; on: number }[],
  judged: Judged[],
  unexpected: Heard[],
  duration: number,
  density: (t: number) => number,
  isCredited: (id: number) => boolean,
): ModeResult {
  const r = emptyResult();
  r.minutes = duration / 60;
  for (let t = 0.05; t < duration; t += 0.1) r.bins[binOf(density(t))].minutes += 0.1 / 60;
  const offsets = new Map<number, number>();
  for (const { j, frame } of judged) {
    if (j.noteId === undefined || j.kind === 'miss') continue;
    if (j.offsetMs !== undefined) offsets.set(j.noteId, j.offsetMs);
    if (frame < items[j.noteId].on - 0.03) r.early++;
  }
  const wrongs: { midi: number; on: number; caught: boolean; naive: boolean }[] = [];
  items.forEach((it, id) => {
    if (it.played < LO || it.played > HI || it.on > duration - TAIL) return;
    if (it.played === it.written) {
      r.correct++;
      const bin = r.bins[binOf(density(it.on))];
      bin.correct++;
      if (isCredited(id)) {
        r.credited++;
        bin.credited++;
        const o = offsets.get(id);
        if (o !== undefined) r.offsets.push(o);
      }
    } else {
      r.wrongPlayed++;
      if (isCredited(id)) r.wrongCredited++;
      wrongs.push({ midi: it.played, on: it.on, caught: false, naive: false });
    }
  });
  const chords = new Map<number, number[]>();
  items.forEach((it, id) => chords.set(it.on, [...(chords.get(it.on) ?? []), id]));
  for (const ids of chords.values()) {
    if (ids.length < 3 || ids.some((id) => items[id].played !== items[id].written || items[id].played < LO || items[id].played > HI || items[id].on > duration - TAIL)) continue;
    r.chords++;
    if (ids.every(isCredited)) r.chordsWhole++;
  }
  /** The wrong note a detection of `midi` reported at `at` stands for, if any. */
  const blame = (midi: number, at: number, key: 'caught' | 'naive') =>
    wrongs.find((w) => !w[key] && w.midi === midi && at > w.on - 0.1 && at - w.on < 0.6);
  const falseKind = (midi: number, at: number): FalseKind => {
    let near = -1;
    items.forEach((it, id) => {
      if (it.played === midi && Math.abs(at - it.on) < 1 && (near < 0 || Math.abs(at - it.on) < Math.abs(at - items[near].on))) near = id;
    });
    if (near >= 0) return isCredited(near) ? 'again' : at > items[near].on ? 'late' : 'early';
    const gaps = items.filter((it) => it.on < at + 0.05 && it.on > at - 2).map((it) => Math.abs(midi - it.played));
    if (gaps.some((d) => [12, 19, 24, 28, 31].includes(d))) return 'partial';
    if (gaps.some((d) => d <= 2)) return 'beside';
    return 'other';
  };
  for (const { j, at } of judged) {
    if (j.kind !== 'wrong' || at > duration - TAIL + 0.6) continue;
    const w = blame(j.midi, at, 'caught');
    if (w) {
      w.caught = true;
      w.naive = true;
      r.wrongCaught++;
      r.naiveCaught++;
    } else {
      r.falseWrong++;
      r.falseKinds[falseKind(j.midi, at)]++;
      r.naiveFalse++;
      r.bins[binOf(density(at))].falseWrong++;
    }
  }
  for (const h of unexpected) {
    if (h.at > duration - TAIL + 0.6) continue;
    const w = blame(h.midi, h.at, 'naive');
    if (w) {
      w.naive = true;
      r.naiveCaught++;
    } else r.naiveFalse++;
  }
  return r;
}

export interface Transcription {
  /** Estimated notes, reference notes and matches at 50 ms, in the detector's range and over the whole keyboard. */
  est: number;
  refRange: number;
  matchRange: number;
  refAll: number;
  /** Reference notes in range and matches, by density bin. */
  bins: Record<string, { ref: number; match: number }>;
}

/** The detector with no expectations, scored as note transcription (onsets within 50 ms, as in mir_eval). */
function transcribe(piece: Piece, x: Float32Array, tuning: Tuning): Transcription {
  const duration = x.length / piece.rate;
  const est: Heard[] = [];
  listen(x, piece.rate, tuning, () => ({}), (h) => est.push(h));
  const refs = piece.notes.filter((n) => n.on <= duration - TAIL);
  const inRange = refs.filter((n) => n.midi >= LO && n.midi <= HI);
  const estimated = est.filter((h) => h.at <= duration - TAIL + 0.05);
  let matches = 0;
  const density = densityOf(piece.notes);
  const bins = Object.fromEntries(BINS.map(([, , name]) => [name, { ref: 0, match: 0 }]));
  for (const n of inRange) bins[binOf(density(n.on))].ref++;
  for (let midi = LO; midi <= HI; midi++) {
    const r = inRange.filter((n) => n.midi === midi).map((n) => n.on);
    const e = estimated.filter((h) => h.midi === midi).map((h) => h.at);
    // With one tolerance for every pair, matching both lists in time order is optimal.
    let i = 0;
    let k = 0;
    while (i < r.length && k < e.length) {
      if (Math.abs(r[i] - e[k]) <= 0.05) {
        matches++;
        bins[binOf(density(r[i]))].match++;
        i++;
        k++;
      } else if (r[i] < e[k]) i++;
      else k++;
    }
  }
  return { est: estimated.length, refRange: inRange.length, matchRange: matches, refAll: refs.length, bins };
}

export interface MaestroResult {
  play: ModeResult;
  wait: ModeResult;
  transcription: Transcription;
  /** Play mode with every note played LATE seconds after it is written (Keyfall's songs only). */
  late?: ModeResult;
  /** Play mode with the keys of a chord struck APART (Keyfall's songs only). */
  apart?: ModeResult;
}

/** How late the songs are played in the late run: inside the widest timing window. */
const LATE = 0.15;
/** How far from its chord each key is struck, in seconds (the standard deviation): as an even player does, and as a learner's two hands do. */
const TOGETHER = 0.005;
const APART = 0.025;

export const seedOf = (id: string) => 1 + [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7);

/** A recording as a phone hears it in the condition. */
const heardIn = (samples: Float32Array, rate: number, condition: Condition, seed: number) =>
  scaled(withNoise(samples, rate, condition.snr, seed % 240), condition.gain);

/** Play mode, wait mode and transcription of one recording, and with `late`, play mode played late. */
function runPiece(id: string, piece: Piece, samples: Float32Array, condition: Condition, tuning: Tuning, late = false): MaestroResult {
  const seed = seedOf(id);
  const x = heardIn(samples, piece.rate, condition, seed);
  const result: MaestroResult = { play: playMode(piece, x, tuning, seed), wait: waitMode(piece, x, tuning, seed), transcription: transcribe(piece, x, tuning) };
  if (late) result.late = playMode(piece, x, tuning, seed, LATE);
  return result;
}

function runMaestro(id: string, condition: Condition, tuning: Tuning): MaestroResult {
  const piece: Piece = JSON.parse(readFileSync(new URL(`maestro/${id}.json`, DATA), 'utf8'));
  return runPiece(id, piece, readWav(`maestro/${id}.wav`).samples, condition, tuning);
}

// Keyfall's songs, played on the Iowa Steinway ---------------------------------------

/** The song library and the course's exercises, in a fixed order. */
export function songDefs(): SongDef[] {
  const out = new Map<string, SongDef>();
  for (const s of SONGS) out.set(s.id, s);
  for (const u of UNITS) {
    for (const l of u.lessons) for (const st of l.steps) if (st.kind === 'play' && !out.has(st.song.id)) out.set(st.song.id, st.song);
  }
  return [...out.values()];
}

const recordings = new Map<number, { rate: number; samples: Float32Array; onset: number }>();

/** The mf recording of a key and where its note starts. */
function recording(midi: number) {
  let r = recordings.get(midi);
  if (!r) {
    const { rate, samples } = readWav(`iowa/mf.${midi}.wav`);
    let peak = 0;
    for (const v of samples) peak = Math.max(peak, Math.abs(v));
    let onset = 0;
    while (onset < samples.length && Math.abs(samples[onset]) < 0.1 * peak) onset++;
    r = { rate, samples, onset };
    recordings.set(midi, r);
  }
  return r;
}

/** Mixes notes from the Iowa piano's mf recordings, each at a gain, with a second of quiet after the last. */
export function mix(notes: readonly Note[], gainOf: (n: Note) => number): { rate: number; samples: Float32Array } {
  const rate = recording(LO).rate;
  const out = new Float32Array(Math.ceil((Math.max(...notes.map((n) => n.off)) + 1) * rate));
  const pre = Math.round(0.01 * rate);
  const fade = Math.round(0.01 * rate);
  for (const n of notes) {
    const r = recording(n.midi);
    const gain = gainOf(n);
    const from = r.onset - pre;
    const at = Math.round(n.on * rate) - pre;
    const release = pre + Math.round((n.off - n.on) * rate);
    const stop = Math.min(r.samples.length - from, release + Math.round(0.4 * rate));
    for (let k = 0; k < stop; k++) {
      const i = at + k;
      if (i < 0 || i >= out.length) continue;
      let g = gain * Math.min(1, k / pre, (r.samples.length - from - k) / fade);
      // The damper: about 40 dB down within a fifth of a second.
      if (k > release) g *= Math.exp(-(k - release) / (0.05 * rate));
      out[i] += r.samples[from + k] * g;
    }
  }
  return { rate, samples: out };
}

/**
 * A song at its written tempo as a player might play it: each note is the Steinway's mf
 * recording of its key, from 6 dB softer to 3 dB louder, struck off the beat by a random
 * 20 ms or so (and each key of a chord by `spread`, in seconds, more), and damped 30 ms
 * before its written end.
 */
export function renderSong(def: SongDef, seed: number, spread = TOGETHER): { piece: Piece; samples: Float32Array } {
  const score = parseSong(def);
  const rand = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
  const spb = 60 / score.bpm;
  const lead = 1;
  const late = new Map<number, number>();
  const notes: Note[] = [];
  for (const n of score.notes) {
    if (n.midi < LO || n.midi > HI) continue;
    let shift = late.get(n.start);
    if (shift === undefined) late.set(n.start, (shift = 0.02 * gauss()));
    const on = lead + n.start * spb + shift + spread * gauss();
    notes.push({ midi: n.midi, on, off: Math.max(on + 0.08, lead + (n.start + n.dur) * spb - 0.03), velocity: 64 });
  }
  const { rate, samples } = mix(notes, () => Math.pow(10, (9 * rand() - 6) / 20));
  return { piece: { composer: def.composer, title: def.title, year: 0, rate, notes }, samples };
}

function runSong(id: string, condition: Condition, tuning: Tuning): MaestroResult {
  const def = songDefs().find((d) => d.id === id);
  if (!def) throw new Error(`Unknown song ${id}`);
  const seed = seedOf(id);
  const { piece, samples } = renderSong(def, seed);
  const loose = renderSong(def, seed, APART);
  const apart = playMode(loose.piece, heardIn(loose.samples, loose.piece.rate, condition, seed), tuning, seed);
  return { ...runPiece(id, piece, samples, condition, tuning, true), apart };
}

// Iowa: single notes of a real Steinway ---------------------------------------------

export interface NoteResult {
  midi: number;
  /** Seconds from the note's start to the frame that reported it; null when not heard within a second. */
  latency: number | null;
  /** Other keys reported while it sounded, and how many of those the detector was sure of. */
  extra: number;
  extraSure: number;
  /** With nothing expected: the first key reported. */
  freeFirst: number | null;
  /** With nothing expected, as in the drill that asks for keys by name: whether the key's own name was given as an answer, and how many of the 11 others. */
  named: boolean;
  misnamed: number;
  /** Expecting a key `d` semitones away: whether the wrong key was credited, whether it would answer a drill, and whether the played one was reported as sure. */
  wrong: { d: number; credited: boolean; answered: boolean; caught: boolean }[];
}

const WRONG_SHIFTS = [-12, -7, -4, -2, -1, 1, 2, 4, 7, 12];

function runIowa(dyn: string, condition: Condition, set: Set, tuning: Tuning): NoteResult[] {
  const out: NoteResult[] = [];
  for (let midi = LO; midi <= HI; midi++) {
    if (midi % 2 !== (set === 'tune' ? 0 : 1)) continue;
    const audio = readWav(`iowa/${dyn}.${midi}.wav`);
    const s = audio.samples;
    let peak = 0;
    for (const v of s) peak = Math.max(peak, Math.abs(v));
    let onsetIdx = 0;
    while (onsetIdx < s.length && Math.abs(s[onsetIdx]) < 0.1 * peak) onsetIdx++;
    const onset = onsetIdx / audio.rate;
    const x = scaled(withNoise(s, audio.rate, condition.snr, midi * 1.3, onsetIdx, Math.min(s.length, onsetIdx + audio.rate)), condition.gain);
    const after = (h: Heard) => h.at > onset - 0.1;

    // Waiting for the note, as in wait mode.
    let latency: number | null = null;
    let extra = 0;
    let extraSure = 0;
    listen(x, audio.rate, tuning, () => (latency === null ? { keys: [midi] } : {}), (h) => {
      if (!after(h)) return;
      if (h.midi === midi && latency === null) {
        if (h.frame - onset <= 1) latency = h.frame - onset;
      } else if (h.midi !== midi) {
        extra++;
        if (h.sure) extraSure++;
      }
    });

    // Expecting nothing, as in free play.
    let freeFirst: number | null = null;
    const names = new Set<number>();
    listen(x, audio.rate, tuning, () => ({}), (h) => {
      if (!after(h)) return;
      freeFirst ??= h.midi;
      if (h.strong && h.frame - onset <= 1) names.add(h.midi % 12);
    });
    const named = names.delete(midi % 12);

    // Expecting a different key: the player struck the wrong one.
    const start = x.subarray(0, onsetIdx + Math.round(1.1 * audio.rate));
    const wrong = WRONG_SHIFTS.filter((d) => midi + d >= LO && midi + d <= HI).map((d) => {
      let credited = false;
      let answered = false;
      let caught = false;
      listen(start, audio.rate, tuning, () => (credited ? {} : { keys: [midi + d] }), (h) => {
        if (!after(h)) return;
        if (h.midi === midi + d) {
          credited = true;
          if (h.strong) answered = true;
        } else if (h.midi === midi && h.sure) caught = true;
      });
      return { d, credited, answered, caught };
    });
    out.push({ midi, latency, extra, extraSure, freeFirst, named, misnamed: names.size, wrong });
  }
  return out;
}

// Room noise alone ------------------------------------------------------------------

export interface SilenceResult {
  minutes: number;
  /** Keys reported with nothing expected, and how many of them were sure (each a wrong note in play mode). */
  keys: number;
  sure: number;
  /** Middle C reported while it was expected, as in wait mode waiting for it. */
  waited: number;
}

/** The living-room noise alone at `level` dB full scale, half of it for each set: what the detector reports when nothing is played. */
function runSilence(level: number, set: Set, tuning: Tuning): SilenceResult {
  noise ??= readWav('demand-living.wav');
  const half = Math.floor(noise.samples.length / 2);
  const part = set === 'tune' ? noise.samples.subarray(0, half) : noise.samples.subarray(half);
  const x = scaled(part, level - 10 * Math.log10(power(part)));
  const result: SilenceResult = { minutes: x.length / noise.rate / 60, keys: 0, sure: 0, waited: 0 };
  listen(x, noise.rate, tuning, () => ({}), (h) => {
    result.keys++;
    if (h.sure) result.sure++;
  });
  listen(x, noise.rate, tuning, () => ({ keys: [60] }), (h) => {
    if (h.midi === 60) result.waited++;
  });
  return result;
}

// Tasks and the report ----------------------------------------------------------------

/** Every task of a set, for the named kinds (maestro, songs, iowa, silence) and conditions, or all of them. */
export function tasks(opts: { set: Set; only?: string[]; conditions?: string[] }): Task[] {
  const manifest: { pieces: string[] } = JSON.parse(readFileSync(new URL('manifest.json', DATA), 'utf8'));
  const conditions = CONDITIONS.filter((c) => !opts.conditions || opts.conditions.includes(c.name));
  const wants = (kind: string) => !opts.only || opts.only.includes(kind);
  const split = opts.set === 'tune' ? 'validation' : 'test';
  const songs = songDefs().filter((_, i) => i % 2 === (opts.set === 'tune' ? 0 : 1));
  // Longest first, so that no worker is left with a long task at the end.
  const out: Task[] = [];
  if (wants('iowa')) for (const condition of conditions) for (const dyn of ['pp', 'mf', 'ff'] as const) out.push({ kind: 'iowa', dyn, condition, set: opts.set });
  if (wants('maestro')) {
    for (const condition of conditions) for (const id of manifest.pieces.filter((p) => p.startsWith(`${split}-`))) out.push({ kind: 'maestro', id, condition });
  }
  if (wants('songs')) for (const condition of conditions) for (const s of songs) out.push({ kind: 'song', id: s.id, condition });
  if (wants('silence')) for (const level of SILENCE_LEVELS) out.push({ kind: 'silence', level, set: opts.set });
  return out;
}

export type TaskResult = MaestroResult | NoteResult[] | SilenceResult;

export function runTask(task: Task, tuning: Tuning): TaskResult {
  if (task.kind === 'maestro') return runMaestro(task.id, task.condition, tuning);
  if (task.kind === 'song') return runSong(task.id, task.condition, tuning);
  if (task.kind === 'silence') return runSilence(task.level, task.set, tuning);
  return runIowa(task.dyn, task.condition, task.set, tuning);
}

const pct = (a: number, b: number) => (b === 0 ? '  n/a' : `${((100 * a) / b).toFixed(1).padStart(5)}%`);

function quantile(values: number[], q: number): number {
  if (values.length === 0) return NaN;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

function sumModes(rs: ModeResult[]): ModeResult {
  const t = emptyResult();
  for (const r of rs) {
    for (const k of Object.keys(t) as (keyof ModeResult)[]) {
      if (k === 'offsets') t.offsets.push(...r.offsets);
      else if (k === 'falseKinds') for (const kind of FALSE_KINDS) t.falseKinds[kind] += r.falseKinds[kind];
      else if (k === 'bins') {
        for (const [name, b] of Object.entries(r.bins)) {
          const tb = t.bins[name];
          tb.correct += b.correct;
          tb.credited += b.credited;
          tb.falseWrong += b.falseWrong;
          tb.minutes += b.minutes;
        }
      } else t[k] += r[k];
    }
  }
  return t;
}

/** The report on play mode, wait mode and transcription over a group of recordings. */
function pieceReport(heading: string, pieces: MaestroResult[], lines: string[]): Record<string, unknown> {
  const cond: Record<string, unknown> = {};
  lines.push(`\n== ${heading}`);
  for (const mode of ['play', 'wait'] as const) {
    const t = sumModes(pieces.map((m) => m[mode]));
    const abs = t.offsets.map(Math.abs);
    const within = (ms: number) => abs.filter((v) => v <= ms).length;
    lines.push(
      `${mode.padEnd(5)} right notes credited ${pct(t.credited, t.correct)} of ${t.correct}` +
        ` | wrong notes credited ${pct(t.wrongCredited, t.wrongPlayed)}, caught ${pct(t.wrongCaught, t.wrongPlayed)} of ${t.wrongPlayed}` +
        ` | false wrong notes ${(t.falseWrong / t.minutes).toFixed(2)}/min (${pct(t.falseWrong, t.correct)} of right notes)` +
        ` | chords of three keys or more heard whole ${pct(t.chordsWhole, t.chords)} of ${t.chords}, notes credited before they were struck ${t.early}` +
        ` | judging every key: caught ${pct(t.naiveCaught, t.wrongPlayed)}, false ${(t.naiveFalse / t.minutes).toFixed(1)}/min`,
    );
    if (t.falseWrong > 0) lines.push('      false wrong notes were: ' + FALSE_KINDS.map((k) => `${k} ${t.falseKinds[k]}`).join(', '));
    lines.push(
      '      by onsets a second: ' +
        BINS.map(([, , name]) => {
          const b = t.bins[name];
          return `${name}: credited ${pct(b.credited, b.correct)} of ${b.correct}, false wrong ${(b.falseWrong / Math.max(1e-9, b.minutes)).toFixed(2)}/min over ${b.minutes.toFixed(1)} min`;
        }).join(' | '),
    );
    if (mode === 'play') {
      lines.push(
        `      timing of credited notes: median ${quantile(t.offsets, 0.5).toFixed(0)} ms, p10 ${quantile(t.offsets, 0.1).toFixed(0)}, p90 ${quantile(t.offsets, 0.9).toFixed(0)}` +
          ` | within ${WINDOWS.perfect} ms ${pct(within(WINDOWS.perfect), abs.length)}, ${WINDOWS.good} ms ${pct(within(WINDOWS.good), abs.length)}`,
      );
    }
    cond[mode] = { ...t, offsets: undefined, offsetMedian: quantile(t.offsets, 0.5), offsetP10: quantile(t.offsets, 0.1), offsetP90: quantile(t.offsets, 0.9), withinPerfect: within(WINDOWS.perfect) / Math.max(1, abs.length), withinGood: within(WINDOWS.good) / Math.max(1, abs.length) };
  }
  const tr = pieces.map((m) => m.transcription).reduce((a, b) => ({
    est: a.est + b.est,
    refRange: a.refRange + b.refRange,
    matchRange: a.matchRange + b.matchRange,
    refAll: a.refAll + b.refAll,
    bins: Object.fromEntries(Object.entries(a.bins).map(([k, v]) => [k, { ref: v.ref + b.bins[k].ref, match: v.match + b.bins[k].match }])),
  }));
  const p = tr.matchRange / Math.max(1, tr.est);
  const rRange = tr.matchRange / Math.max(1, tr.refRange);
  const rAll = tr.matchRange / Math.max(1, tr.refAll);
  const f = (a: number, b: number) => (a + b === 0 ? 0 : (2 * a * b) / (a + b));
  lines.push(`transcription (onsets within 50 ms): precision ${pct(tr.matchRange, tr.est)}, recall ${pct(tr.matchRange, tr.refRange)} in range (${pct(tr.matchRange, tr.refAll)} of all keys), F1 ${(100 * f(p, rRange)).toFixed(1)} in range, ${(100 * f(p, rAll)).toFixed(1)} over all keys`);
  lines.push('      recall by onsets a second: ' + BINS.map(([, , name]) => `${name}: ${pct(tr.bins[name].match, tr.bins[name].ref)} of ${tr.bins[name].ref}`).join(' | '));
  cond.transcription = { ...tr, precision: p, recallRange: rRange, recallAll: rAll, f1Range: f(p, rRange), f1All: f(p, rAll) };
  for (const [key, how] of [
    ['late', `every note ${LATE * 1000} ms late`],
    ['apart', `keys struck ${APART * 1000} ms or so from their chord`],
  ] as const) {
    const runs = pieces.flatMap((m) => m[key] ?? []);
    if (!runs.length) continue;
    const t = sumModes(runs);
    lines.push(
      `play, ${how}: right notes credited ${pct(t.credited, t.correct)} of ${t.correct}` +
        ` | false wrong notes ${(t.falseWrong / t.minutes).toFixed(2)}/min (${pct(t.falseWrong, t.correct)} of right notes)`,
    );
    cond[key] = { ...t, offsets: undefined };
  }
  return cond;
}

/** A plain-text report and the numbers behind it. */
export function summarize(results: { task: Task; result: TaskResult }[]) {
  const lines: string[] = [];
  const summary: Record<string, unknown> = {};
  const conditionOf = (task: Task) => ('condition' in task ? task.condition.name : null);
  const names = [...new Set(results.map((r) => conditionOf(r.task)).filter((n) => n !== null))];
  for (const name of names) {
    const of = results.filter((r) => conditionOf(r.task) === name);
    const cond: Record<string, unknown> = {};
    const maestro = of.filter((r) => r.task.kind === 'maestro').map((r) => r.result as MaestroResult);
    if (maestro.length) cond.maestro = pieceReport(`MAESTRO, ${name}: ${maestro.length} performances`, maestro, lines);
    const songs = of.filter((r) => r.task.kind === 'song').map((r) => r.result as MaestroResult);
    if (songs.length) cond.songs = pieceReport(`Keyfall songs on the Iowa Steinway, ${name}: ${songs.length} pieces`, songs, lines);
    const iowa = of.filter((r) => r.task.kind === 'iowa');
    if (iowa.length) {
      lines.push(`\n== Iowa single notes, ${name}`);
      const dyns: Record<string, unknown> = {};
      for (const r of iowa) {
        const dyn = (r.task as { dyn: string }).dyn;
        const notes = r.result as NoteResult[];
        const heard = notes.filter((n) => n.latency !== null);
        const lat = heard.map((n) => 1000 * (n.latency as number));
        const free = notes.filter((n) => n.freeFirst === n.midi).length;
        const octave = notes.filter((n) => n.freeFirst !== null && n.freeFirst !== n.midi && Math.abs(n.freeFirst - n.midi) % 12 === 0).length;
        const wrongs = notes.flatMap((n) => n.wrong);
        const tallyOf = (ws: NoteResult['wrong']) => ({ n: ws.length, credited: ws.filter((w) => w.credited).length, answered: ws.filter((w) => w.answered).length, caught: ws.filter((w) => w.caught).length });
        const all = tallyOf(wrongs);
        const byShift = Object.fromEntries(WRONG_SHIFTS.map((d) => [d, tallyOf(wrongs.filter((w) => w.d === d))]));
        const shiftText = WRONG_SHIFTS.map((d) => `${d > 0 ? '+' : ''}${d} ${byShift[d].credited}/${byShift[d].n}`).join(', ');
        const named = notes.filter((n) => n.named).length;
        const misnamed = notes.reduce((a, n) => a + n.misnamed, 0);
        const misses = notes.filter((n) => n.latency === null).map((n) => n.midi);
        lines.push(
          `${dyn}: heard ${heard.length}/${notes.length}, latency median ${quantile(lat, 0.5).toFixed(0)} ms p90 ${quantile(lat, 0.9).toFixed(0)}` +
            ` | other keys ${notes.reduce((a, n) => a + n.extra, 0)} (sure ${notes.reduce((a, n) => a + n.extraSure, 0)})` +
            ` | expecting nothing: right ${free}/${notes.length}, octave errors ${octave}` +
            (misses.length ? ` | missed ${misses.join(' ')}` : ''),
        );
        lines.push(
          `    another key expected: credited ${pct(all.credited, all.n)}, answers a drill ${pct(all.answered, all.n)}, the one played caught ${pct(all.caught, all.n)} of ${all.n} | credited by semitones off: ${shiftText}`,
          `    asked for by name: known ${named}/${notes.length}, taken for another name ${pct(misnamed, 11 * notes.length)}`,
        );
        dyns[dyn] = {
          heard: heard.length,
          notes: notes.length,
          latencyMedian: quantile(lat, 0.5),
          latencyP90: quantile(lat, 0.9),
          extra: notes.reduce((a, n) => a + n.extra, 0),
          extraSure: notes.reduce((a, n) => a + n.extraSure, 0),
          freeRight: free,
          freeOctave: octave,
          named,
          misnamed,
          wrong: { all, ...byShift },
          missed: misses,
        };
      }
      cond.iowa = dyns;
    }
    summary[name] = cond;
  }
  const silences = results.filter((r) => r.task.kind === 'silence');
  if (silences.length) {
    lines.push('\n== Room noise alone');
    const levels: Record<string, unknown> = {};
    for (const r of silences) {
      const level = (r.task as { level: number }).level;
      const s = r.result as SilenceResult;
      const perMin = (n: number) => (n / s.minutes).toFixed(2);
      lines.push(`${level} dBFS, ${s.minutes.toFixed(1)} min: keys heard ${perMin(s.keys)}/min (sure ${perMin(s.sure)}/min) | waiting for middle C: heard ${perMin(s.waited)}/min`);
      levels[level] = { ...s, keysPerMinute: s.keys / s.minutes, surePerMinute: s.sure / s.minutes, waitedPerMinute: s.waited / s.minutes };
    }
    summary['room noise alone'] = levels;
  }
  return { text: lines.join('\n'), summary };
}
