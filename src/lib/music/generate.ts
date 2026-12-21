// Generated material for drills: rhythms to tap, pieces to sight-read and the items of ear
// tests. Every generator takes a seed or a seeded source, so a drill can be replayed and tested.
import type { Hand, SongDef } from './score';
import { keyAlterations, letterOf, spellingToMidi, type Spelling } from './theory';

/** A seeded source of numbers in [0, 1): mulberry32. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)];
}

function weighted<T>(rand: () => number, list: readonly T[], weight: (item: T) => number): T {
  const total = list.reduce((sum, item) => sum + weight(item), 0);
  let r = rand() * total;
  for (const item of list) {
    r -= weight(item);
    if (r < 0) return item;
  }
  return list[list.length - 1];
}

// Keys ---------------------------------------------------------------------------------

export type KeyName = 'C' | 'G' | 'D' | 'A' | 'F' | 'Am' | 'Em' | 'Dm';

export interface KeyInfo {
  /** Diatonic step of the tonic, 0 = C. */
  step: number;
  minor: boolean;
  /** Key signature in fifths. */
  fifths: number;
  label: string;
}

export const KEYS: Record<KeyName, KeyInfo> = {
  C: { step: 0, minor: false, fifths: 0, label: 'C major' },
  G: { step: 4, minor: false, fifths: 1, label: 'G major' },
  D: { step: 1, minor: false, fifths: 2, label: 'D major' },
  A: { step: 5, minor: false, fifths: 3, label: 'A major' },
  F: { step: 3, minor: false, fifths: -1, label: 'F major' },
  Am: { step: 5, minor: true, fifths: 0, label: 'A minor' },
  Em: { step: 2, minor: true, fifths: 1, label: 'E minor' },
  Dm: { step: 1, minor: true, fifths: -1, label: 'D minor' },
};

/**
 * The spelling of a scale degree: 0 is the tonic in `octave`, 7 the tonic an octave up and
 * -1 the note below the tonic. `harmonic` raises a minor key's seventh.
 */
export function degree(key: KeyName, deg: number, octave: number, harmonic = false): Spelling {
  const k = KEYS[key];
  const abs = k.step + deg;
  const step = ((abs % 7) + 7) % 7;
  let alter = keyAlterations(k.fifths)[step];
  if (harmonic && k.minor && ((deg % 7) + 7) % 7 === 6) alter += 1;
  return { step, alter, octave: octave + Math.floor(abs / 7) };
}

export function degreeMidi(key: KeyName, deg: number, octave: number, harmonic = false): number {
  return spellingToMidi(degree(key, deg, octave, harmonic));
}

/** Keyfall notation for a spelling, such as F#4 or Bb3. */
export function pitchText(s: Spelling): string {
  const acc = s.alter === 1 ? '#' : s.alter === -1 ? 'b' : s.alter === 2 ? '##' : s.alter === -2 ? 'bb' : '';
  return letterOf(s.step) + acc + s.octave;
}

/** Octave of the tonic where a hand's five-finger position starts: the right thumb or the left fifth finger on the tonic, inside the staff. */
export function homeOctave(hand: Hand, key: KeyName): number {
  return hand === 'R' ? 4 : KEYS[key].step <= 2 ? 3 : 2;
}

// Rhythms ------------------------------------------------------------------------------

/** Note values a rhythm may use: whole, dotted half, half, quarter, a pair of eighths, a dotted quarter and eighth, and quarter and half rests. */
export type RhythmValue = 'w' | 'h.' | 'h' | 'q' | 'ee' | 'q.e' | 'rq' | 'rh';

interface Cell {
  beats: number;
  /** Durations as Keyfall writes them. */
  parts: string[];
  rest?: boolean;
}

const CELLS: Record<RhythmValue, Cell> = {
  w: { beats: 4, parts: ['w'] },
  'h.': { beats: 3, parts: ['h.'] },
  h: { beats: 2, parts: ['h'] },
  q: { beats: 1, parts: ['q'] },
  ee: { beats: 1, parts: ['e', 'e'] },
  'q.e': { beats: 2, parts: ['q.', 'e'] },
  rq: { beats: 1, parts: ['q'], rest: true },
  rh: { beats: 2, parts: ['h'], rest: true },
};

const WEIGHT: Record<RhythmValue, number> = { w: 1, 'h.': 1.2, h: 2, q: 3, ee: 2, 'q.e': 1.5, rq: 0.7, rh: 0.5 };

/** Beats of a written duration. */
export const BEATS: Record<string, number> = { w: 4, 'h.': 3, h: 2, 'q.': 1.5, q: 1, e: 0.5 };
const DURATION_OF_BEATS: Record<number, string> = { 4: 'w', 3: 'h.', 2: 'h', 1.5: 'q.', 1: 'q', 0.5: 'e' };

/** Keyfall's letter for a length in beats. */
export function durationText(beats: number): string {
  const d = DURATION_OF_BEATS[beats];
  if (!d) throw new Error(`No single note lasts ${beats} beats`);
  return d;
}

export function barBeats(time: [number, number]): number {
  return (time[0] * 4) / time[1];
}

export interface RhythmSpec {
  time: [number, number];
  bars: number;
  values: RhythmValue[];
  /** A value that must appear at least once. */
  must?: RhythmValue;
}

/** Whether a value may start on `beat` of a bar: values of two beats start on a strong beat in 4/4, longer ones on the first. */
function fits(cell: Cell, beat: number, bar: number, limit: number): boolean {
  if (beat + cell.beats > limit + 1e-9) return false;
  if (cell.beats === 1) return true;
  if (cell.beats >= 3) return beat === 0;
  return bar === 4 ? beat % 2 === 0 : true;
}

/**
 * A rhythm: the values of each bar. Rests never open it, close it or follow each other, and
 * the last note is long where the values allow.
 */
export function rhythm(spec: RhythmSpec, rand: () => number): RhythmValue[][] {
  for (let attempt = 0; ; attempt++) {
    const out = makeRhythm(spec, rand);
    if (!spec.must || attempt >= 50 || out.some((bar) => bar.includes(spec.must!))) return out;
  }
}

function makeRhythm(spec: RhythmSpec, rand: () => number): RhythmValue[][] {
  const bar = barBeats(spec.time);
  const notes = spec.values.filter((v) => !CELLS[v].rest);
  const bars: RhythmValue[][] = [];
  let lastRest = true;
  for (let b = 0; b < spec.bars; b++) {
    let end: RhythmValue | null = null;
    if (b === spec.bars - 1) {
      const longs = notes.filter((v) => CELLS[v].parts.length === 1 && CELLS[v].beats >= 2 && fits(CELLS[v], bar - CELLS[v].beats, bar, bar));
      end = longs.length ? pick(rand, longs) : 'q';
    }
    const limit = bar - (end ? CELLS[end].beats : 0);
    const out: RhythmValue[] = [];
    let pos = 0;
    while (pos < limit - 1e-9) {
      const options = spec.values.filter((v) => fits(CELLS[v], pos, bar, limit) && !(CELLS[v].rest && lastRest));
      const v = options.length ? weighted(rand, options, (o) => WEIGHT[o]) : 'q';
      out.push(v);
      lastRest = !!CELLS[v].rest;
      pos += CELLS[v].beats;
    }
    if (end) out.push(end);
    bars.push(out);
  }
  return bars;
}

/** The written durations of a rhythm's notes and rests, bar by bar. */
export function rhythmParts(bars: RhythmValue[][]): { dur: string; rest: boolean }[][] {
  return bars.map((bar) => bar.flatMap((v) => CELLS[v].parts.map((dur) => ({ dur, rest: !!CELLS[v].rest }))));
}

/** A rhythm's notes as onsets in beats from its start; rests are left out. */
export function onsetsOf(bars: RhythmValue[][]): number[] {
  const out: number[] = [];
  let at = 0;
  for (const bar of rhythmParts(bars)) {
    for (const p of bar) {
      if (!p.rest) out.push(at);
      at += BEATS[p.dur];
    }
  }
  return out;
}

/** A rhythm to listen to, on one key. */
export function rhythmSounds(bars: RhythmValue[][], midi = 72): Sound[] {
  const out: Sound[] = [];
  let at = 0;
  for (const p of rhythmParts(bars).flat()) {
    const dur = BEATS[p.dur];
    if (!p.rest) out.push({ midi, at, dur: dur * 0.9, velocity: 0.8 });
    at += dur;
  }
  return out;
}

/** A rhythm written on one pitch, to show on a staff or play. */
export function rhythmSong(bars: RhythmValue[][], time: [number, number], bpm: number, pitch = 'B4'): SongDef {
  const rh = rhythmParts(bars)
    .map((bar) => bar.map((p) => (p.rest ? 'r' : pitch) + p.dur).join(' '))
    .join(' | ');
  return { id: 'rhythm', title: 'Rhythm', composer: 'Exercise', level: 1, bpm, time, rh };
}

// Sight-reading ------------------------------------------------------------------------

export interface SightSpec {
  key: KeyName;
  /** One hand throughout, or the tune passes from the first hand to the second half way. */
  hands: 'R' | 'L' | 'RL' | 'LR';
  time: [number, number];
  bars: number;
  values: RhythmValue[];
  /** The widest move between neighbouring notes, in scale steps. */
  leap: number;
  /** The notes keep to one direction, repeating at most. */
  oneWay?: boolean;
  bpm: number;
}

/** Scale degrees (0 to 4 of a five-finger position) for `n` notes. */
function melody(n: number, leap: number, oneWay: boolean, endOnTonic: boolean, rand: () => number): number[] {
  if (oneWay) {
    const up = rand() < 0.5;
    const out = [up ? 0 : 4];
    for (let i = 1; i < n; i++) {
      const last = out[i - 1];
      const room = up ? 4 - last : last;
      const repeated = i >= 2 && out[i - 2] === last;
      const move = room > 0 && (repeated || rand() < 0.75) ? 1 : 0;
      out.push(up ? last + move : last - move);
    }
    return out;
  }
  const out = [pick(rand, [0, 0, 2, 4])];
  for (let i = 1; i < n; i++) {
    const last = out[i - 1];
    const options: number[] = [];
    for (let d = -leap; d <= leap; d++) {
      const next = last + d;
      if (next < 0 || next > 4 || (d === 0 && i >= 2 && out[i - 2] === last)) continue;
      options.push(next);
    }
    // Steps are likelier than repeated notes and skips.
    out.push(weighted(rand, options, (o) => (Math.abs(o - last) === 1 ? 3 : o === last ? 1 : 1.2)));
  }
  if (endOnTonic) {
    out[n - 1] = 0;
    for (let i = n - 2; i >= 0; i--) {
      const d = out[i] - out[i + 1];
      if (Math.abs(d) > leap) out[i] = out[i + 1] + Math.sign(d) * leap;
    }
  }
  return out;
}

/**
 * A piece to sight-read in a five-finger position on the tonic, with the finger of each
 * hand's first note marked and the tune ending on the tonic.
 */
export function sightPiece(spec: SightSpec, seed: number): SongDef {
  const rand = rng(seed);
  const order: Hand[] = spec.hands === 'RL' ? ['R', 'L'] : spec.hands === 'LR' ? ['L', 'R'] : [spec.hands];
  const lengths = order.length === 2 ? [Math.ceil(spec.bars / 2), Math.floor(spec.bars / 2)] : [spec.bars];
  const rest = `r${durationText(barBeats(spec.time))}`;
  const text: Record<Hand, string[]> = { R: [], L: [] };
  order.forEach((hand, part) => {
    const bars = rhythm({ time: spec.time, bars: lengths[part], values: spec.values }, rand);
    const parts = rhythmParts(bars);
    const count = parts.flat().filter((p) => !p.rest).length;
    const degs = melody(count, spec.leap, !!spec.oneWay, part === order.length - 1, rand);
    const octave = homeOctave(hand, spec.key);
    let i = 0;
    const written = parts.map((bar) =>
      bar
        .map((p) => {
          if (p.rest) return `r${p.dur}`;
          const deg = degs[i];
          const finger = i === 0 ? `@${hand === 'R' ? deg + 1 : 5 - deg}` : '';
          i++;
          return pitchText(degree(spec.key, deg, octave)) + p.dur + finger;
        })
        .join(' '),
    );
    for (const h of order) text[h].push(...(h === hand ? written : written.map(() => rest)));
  });
  return {
    id: `sight-${seed}`,
    title: 'Sight-reading',
    composer: 'Exercise',
    level: 1,
    bpm: spec.bpm,
    time: spec.time,
    key: KEYS[spec.key].fifths,
    rh: text.R.length ? text.R.join(' | ') : undefined,
    lh: text.L.length ? text.L.join(' | ') : undefined,
  };
}

// Ear tests ------------------------------------------------------------------------------

/** A note to play: key, onset and length in beats, loudness from 0 to 1. */
export interface Sound {
  midi: number;
  at: number;
  dur: number;
  velocity: number;
}

export type EarDrill = 'high-low' | 'step-skip' | 'major-minor' | 'thirds' | 'metre' | 'change' | 'dynamics' | 'articulation';

export interface EarItem {
  sounds: Sound[];
  /** A second version to compare with the first, played after a pause. */
  again?: Sound[];
  bpm: number;
  options: string[];
  answer: number;
}

export const EAR_QUESTIONS: Record<EarDrill, string> = {
  'high-low': 'Is the second note higher or lower than the first?',
  'step-skip': 'Do the notes move by a step or a skip?',
  'major-minor': 'Is the chord major or minor?',
  thirds: 'Is the interval a major or a minor third?',
  metre: 'Are there two or three beats in a bar?',
  change: 'The phrase is played twice. What changed the second time: the rhythm or a note?',
  dynamics: 'How loud is the phrase?',
  articulation: 'Are the notes smooth or detached?',
};

const note = (midi: number, at: number, dur: number, velocity = 0.7): Sound => ({ midi, at, dur, velocity });

/** A short tune in C major from a rhythm: scale degrees by step or skip around the middle of the treble staff. */
function phrase(bars: RhythmValue[][], rand: () => number): { deg: number; at: number; dur: number }[] {
  const out: { deg: number; at: number; dur: number }[] = [];
  let at = 0;
  let deg = pick(rand, [0, 2, 4]);
  for (const p of rhythmParts(bars).flat()) {
    const dur = BEATS[p.dur];
    if (!p.rest) {
      out.push({ deg, at, dur });
      deg = Math.max(0, Math.min(7, deg + pick(rand, [-2, -1, -1, 1, 1, 2])));
    }
    at += dur;
  }
  return out;
}

export function earItem(drill: EarDrill, seed: number): EarItem {
  const rand = rng(seed);
  switch (drill) {
    case 'high-low': {
      const a = 55 + Math.floor(rand() * 20);
      const up = rand() < 0.5;
      const b = a + (up ? 1 : -1) * (2 + Math.floor(rand() * 10));
      return { sounds: [note(a, 0, 1), note(b, 1.5, 1.5)], bpm: 80, options: ['Higher', 'Lower'], answer: up ? 0 : 1 };
    }
    case 'step-skip': {
      const from = 1 + Math.floor(rand() * 5);
      const skip = rand() < 0.5;
      const to = from + (rand() < 0.5 ? 1 : -1) * (skip ? 2 : 1);
      const sounds = [note(degreeMidi('C', from, 4), 0, 1), note(degreeMidi('C', to, 4), 1.5, 1.5)];
      return { sounds, bpm: 80, options: ['Step', 'Skip'], answer: skip ? 1 : 0 };
    }
    case 'major-minor': {
      const root = 48 + Math.floor(rand() * 13);
      const minor = rand() < 0.5;
      const keys = [root, root + (minor ? 3 : 4), root + 7];
      const sounds = [...keys.map((k, i) => note(k, i, 1)), ...keys.map((k) => note(k, 3.5, 2.5))];
      return { sounds, bpm: 90, options: ['Major', 'Minor'], answer: minor ? 1 : 0 };
    }
    case 'thirds': {
      const a = 57 + Math.floor(rand() * 13);
      const major = rand() < 0.5;
      const size = major ? 4 : 3;
      const keys = rand() < 0.5 ? [a, a + size] : [a + size, a];
      return { sounds: [note(keys[0], 0, 1), note(keys[1], 1.5, 1.5)], bpm: 80, options: ['Major 3rd', 'Minor 3rd'], answer: major ? 0 : 1 };
    }
    case 'metre': {
      const three = rand() < 0.5;
      const time: [number, number] = three ? [3, 4] : [2, 4];
      const bars = rhythm({ time, bars: 4, values: three ? ['q', 'ee', 'h', 'h.'] : ['q', 'ee', 'h'] }, rand);
      const bar = barBeats(time);
      const tune = phrase(bars, rand).map((n) => note(degreeMidi('C', n.deg, 4), n.at, n.dur, Math.abs(n.at % bar) < 1e-9 ? 0.85 : 0.5));
      const bass = Array.from({ length: 4 }, (_, i) => note(i % 2 ? 43 : 48, i * bar, bar * 0.9, 0.75));
      return { sounds: [...tune, ...bass], bpm: 104, options: ['Two', 'Three'], answer: three ? 1 : 0 };
    }
    case 'change': {
      const bars = rhythm({ time: [4, 4], bars: 2, values: ['q', 'ee', 'h'] }, rand);
      const tune = phrase(bars, rand);
      const second = tune.map((n) => ({ ...n }));
      const byRhythm = rand() < 0.5;
      const quarters = second.map((n, i) => (n.dur === 1 && i < second.length - 1 ? i : -1)).filter((i) => i > 0);
      if (byRhythm && quarters.length) {
        // A quarter note becomes two eighths on the same key.
        const i = pick(rand, quarters);
        const n = second[i];
        second.splice(i, 1, { ...n, dur: 0.5 }, { ...n, at: n.at + 0.5, dur: 0.5 });
      } else {
        const i = 1 + Math.floor(rand() * (second.length - 1));
        const n = second[i];
        second[i] = { ...n, deg: n.deg >= 7 ? n.deg - 1 : n.deg <= 0 ? n.deg + 1 : n.deg + pick(rand, [-1, 1]) };
      }
      const sound = (list: typeof tune) => list.map((n) => note(degreeMidi('C', n.deg, 4), n.at, n.dur));
      const changedRhythm = second.length !== tune.length;
      return { sounds: sound(tune), again: sound(second), bpm: 96, options: ['Rhythm', 'A note'], answer: changedRhythm ? 0 : 1 };
    }
    case 'dynamics': {
      const kind = Math.floor(rand() * 4);
      const tune = phrase(rhythm({ time: [4, 4], bars: 2, values: ['q', 'h'] }, rand), rand);
      const last = tune.length - 1 || 1;
      const level = (i: number) => [0.95, 0.28, 0.25 + (0.7 * i) / last, 0.95 - (0.7 * i) / last][kind];
      const sounds = tune.map((n, i) => note(degreeMidi('C', n.deg, 4), n.at, n.dur, level(i)));
      return { sounds, bpm: 96, options: ['Loud', 'Quiet', 'Getting louder', 'Getting quieter'], answer: kind };
    }
    case 'articulation': {
      const detached = rand() < 0.5;
      const tune = phrase(rhythm({ time: [4, 4], bars: 2, values: ['q', 'ee'] }, rand), rand);
      const sounds = tune.map((n) => note(degreeMidi('C', n.deg, 4), n.at, detached ? n.dur * 0.3 : n.dur));
      return { sounds, bpm: 96, options: ['Smooth', 'Detached'], answer: detached ? 1 : 0 };
    }
  }
}

// Playing back ---------------------------------------------------------------------------

export interface PlaybackSpec {
  keys: KeyName[];
  /** How many notes of the scale the tune uses, from the tonic. */
  span: number;
  /** Scale degrees the tune may start on: 0 the tonic, 2 the mediant, 4 the dominant. */
  starts: number[];
  length: number;
}

export interface PlaybackItem {
  key: KeyName;
  tonic: number;
  notes: number[];
}

/** A short tune by step on the first notes of a scale, to play back by ear. */
export function playbackItem(spec: PlaybackSpec, seed: number): PlaybackItem {
  const rand = rng(seed);
  const key = pick(rand, spec.keys);
  const degs = [pick(rand, spec.starts.filter((s) => s < spec.span))];
  while (degs.length < spec.length) {
    const last = degs[degs.length - 1];
    const options = [last - 1, last + 1].filter((d) => d >= 0 && d < spec.span);
    degs.push(pick(rand, options));
  }
  return { key, tonic: degreeMidi(key, 0, 4), notes: degs.map((d) => degreeMidi(key, d, 4)) };
}
