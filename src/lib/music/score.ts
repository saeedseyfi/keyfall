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
}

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
