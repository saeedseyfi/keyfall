import type { Spelling } from './theory';

export type Hand = 'R' | 'L';

export interface ScoreNote {
  id: number;
  midi: number;
  spelling: Spelling;
  /** Onset in beats (quarter notes) from the start of the score. */
  start: number;
  /** Length in beats. */
  dur: number;
  hand: Hand;
  /** Voice index within the hand (0 or 1). */
  voice: number;
  finger?: number;
  /** The dynamic marked for the note, when the voice has any. */
  dyn?: Dynamic;
  /** How loud the note is meant to sound, from 0 to 1, following the dynamics and hairpins. */
  loud?: number;
  staccato?: true;
  accent?: true;
  /** Index in `Score.marks` of the hairpin or slur the note is under. */
  hairpin?: number;
  slur?: number;
}

export type Dynamic = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';

/** Loudness of each dynamic, from 0 to 1. */
export const DYNAMIC_LEVEL: Record<Dynamic, number> = { pp: 0.3, p: 0.42, mp: 0.54, mf: 0.66, f: 0.8, ff: 0.92 };

/** Markings over a stretch of one voice: a dynamic from a beat on, a hairpin or a slur between two beats. */
export type Mark =
  | { t: 'dyn'; hand: Hand; voice: number; at: number; text: Dynamic }
  | { t: 'hairpin'; hand: Hand; voice: number; from: number; to: number; kind: 'cresc' | 'dim' }
  | { t: 'slur'; hand: Hand; voice: number; from: number; to: number };

export interface ScoreRest {
  start: number;
  dur: number;
  hand: Hand;
  voice: number;
}

export interface Measure {
  index: number;
  /** Printed measure number. A pickup measure is number 0. */
  number: number;
  start: number;
  length: number;
}

export interface Score {
  /** Sorted by start, then pitch. A note's id is its index in this array. */
  notes: ScoreNote[];
  rests: ScoreRest[];
  measures: Measure[];
  time: [number, number];
  keyFifths: number;
  bpm: number;
  pickup: number;
  /** Measure length in quarter-note beats. */
  measureBeats: number;
  length: number;
  hands: Hand[];
  voices: Record<Hand, number>;
  range: [number, number];
  marks: Mark[];
}

/** Beat length of a metronome click for a time signature. */
export function clickUnit(time: [number, number]): number {
  const [num, den] = time;
  if (den === 8) return num % 3 === 0 && num > 3 ? 1.5 : 0.5;
  return 4 / den;
}

export type Level = 1 | 2 | 3 | 4 | 5;

/**
 * A piece written in Keyfall's text notation. Each hand is one string per voice.
 *
 * Tokens are separated by spaces:
 * - Note: `C4`, `F#4`, `Bb3`. Chord: `C4+E4+G4`.
 * - Duration letter after the pitch: w h q e s t (whole to 32nd), `.` for dotted: `G4h.`.
 *   Without a letter the previous duration repeats.
 * - Fingering after `@`, one digit per chord note: `C4+E4+G4q@135`.
 * - Tie into the next note of the same pitch with a trailing `~`: `C4h~ C4q`.
 * - Rest: `r` plus duration, e.g. `rq`.
 * - After the fingering, `'` for staccato and `>` for an accent: `C4q'`, `G4h@5>`.
 * - A slur opens with `(` before a note and closes with `)` after one: `(C4q D4 E4)`.
 * - A dynamic stands alone before the notes it marks: `!pp` `!p` `!mp` `!mf` `!f` `!ff`.
 *   `!<` and `!>` start a crescendo or diminuendo that runs to the next dynamic, or to `!/`.
 * - `|` marks a bar line. Bar lengths are checked against the time signature.
 */
export interface SongDef {
  id: string;
  title: string;
  composer: string;
  level: Level;
  bpm: number;
  time: [number, number];
  /** Key signature in fifths: 1 = G major, -1 = F major. */
  key?: number;
  /** Length of the pickup measure in beats. */
  pickup?: number;
  rh?: string | string[];
  lh?: string | string[];
  about?: string;
  tags?: string[];
}
