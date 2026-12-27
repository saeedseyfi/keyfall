// Pitch, spelling and key helpers. MIDI note numbers throughout (60 = middle C).

export const LOWEST_KEY = 21; // A0
export const HIGHEST_KEY = 108; // C8
export const MIDDLE_C = 60;

const STEP_PC = [0, 2, 4, 5, 7, 9, 11] as const;
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

/** What the notes are called: C D E, or Do Re Mi with Do always C. */
export type Naming = 'letters' | 'solfege';
export const SYLLABLES: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

const BLACK = new Set([1, 3, 6, 8, 10]);

export type Letter = (typeof LETTERS)[number];

/** A written note: diatonic step (0 = C ... 6 = B), alteration in semitones, octave. */
export interface Spelling {
  step: number;
  alter: number;
  octave: number;
}

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function isBlackKey(midi: number): boolean {
  return BLACK.has(pitchClass(midi));
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function spellingToMidi(s: Spelling): number {
  return (s.octave + 1) * 12 + STEP_PC[s.step] + s.alter;
}

/** Diatonic position used for staff placement: each step is half a staff space. */
export function diatonicIndex(s: Spelling): number {
  return s.octave * 7 + s.step;
}

const PITCH_RE = /^([A-G])(##|bb|#|b|n)?(-?\d)$/;

export function parsePitch(text: string): Spelling | null {
  const m = PITCH_RE.exec(text);
  if (!m) return null;
  const step = LETTERS.indexOf(m[1] as Letter);
  const acc = m[2] ?? '';
  const alter = acc === '#' ? 1 : acc === '##' ? 2 : acc === 'b' ? -1 : acc === 'bb' ? -2 : 0;
  return { step, alter, octave: Number(m[3]) };
}

/** Parses "C4", "F#3", "Bb5" to a MIDI number. Throws on bad input. */
export function noteToMidi(text: string): number {
  const s = parsePitch(text);
  if (!s) throw new Error(`Bad note name "${text}"`);
  return spellingToMidi(s);
}

/** Spells a MIDI number, preferring sharps or flats to suit the key signature. */
export function spellMidi(midi: number, keyFifths = 0): Spelling {
  const pc = pitchClass(midi);
  const octave = Math.floor(midi / 12) - 1;
  const natural = STEP_PC.indexOf(pc as (typeof STEP_PC)[number]);
  if (natural >= 0) return { step: natural, alter: 0, octave };
  if (keyFifths < 0) {
    // Flat spelling: the step above, lowered.
    const step = STEP_PC.indexOf(((pc + 1) % 12) as (typeof STEP_PC)[number]);
    return { step, alter: -1, octave: pc === 11 ? octave + 1 : octave };
  }
  const step = STEP_PC.indexOf((pc - 1) as (typeof STEP_PC)[number]);
  return { step, alter: 1, octave };
}

export function accidentalSymbol(alter: number): string {
  return alter === 1 ? '♯' : alter === -1 ? '♭' : alter === 2 ? '𝄪' : alter === -2 ? '𝄫' : '';
}

/** "C♯4" style label; pass withOctave=false for "C♯". */
export function spellingLabel(s: Spelling, withOctave = true): string {
  return LETTERS[s.step] + accidentalSymbol(s.alter) + (withOctave ? String(s.octave) : '');
}

export function midiLabel(midi: number, keyFifths = 0, withOctave = true): string {
  return spellingLabel(spellMidi(midi, keyFifths), withOctave);
}

/** A key's name, without its octave. */
export function keyName(midi: number, names: Naming, keyFifths = 0): string {
  const s = spellMidi(midi, keyFifths);
  const letter = LETTERS[s.step];
  return (names === 'solfege' ? SYLLABLES[letter] : letter) + accidentalSymbol(s.alter);
}

export function letterOf(step: number): Letter {
  return LETTERS[step];
}

// Key signatures ----------------------------------------------------------

const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3]; // B E A D G C F

/** Alteration per diatonic step implied by a key signature of `fifths` sharps (or flats if negative). */
export function keyAlterations(fifths: number): number[] {
  const alters = [0, 0, 0, 0, 0, 0, 0];
  if (fifths > 0) for (let i = 0; i < fifths; i++) alters[SHARP_ORDER[i]] = 1;
  if (fifths < 0) for (let i = 0; i < -fifths; i++) alters[FLAT_ORDER[i]] = -1;
  return alters;
}

/** Steps carrying accidentals in a key signature, in the order they are written. */
export function keySignatureSteps(fifths: number): number[] {
  return fifths >= 0 ? SHARP_ORDER.slice(0, fifths) : FLAT_ORDER.slice(0, -fifths);
}

const MAJOR_KEYS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];

export function majorKeyName(fifths: number): string {
  return MAJOR_KEYS[fifths + 7] + ' major';
}

// Chords -----------------------------------------------------------------

interface ChordShape {
  intervals: number[];
  suffix: string;
}

const CHORDS: ChordShape[] = [
  { intervals: [0, 4, 7], suffix: '' },
  { intervals: [0, 3, 7], suffix: 'm' },
  { intervals: [0, 3, 6], suffix: 'dim' },
  { intervals: [0, 4, 8], suffix: 'aug' },
  { intervals: [0, 2, 7], suffix: 'sus2' },
  { intervals: [0, 5, 7], suffix: 'sus4' },
  { intervals: [0, 4, 7, 10], suffix: '7' },
  { intervals: [0, 4, 7, 11], suffix: 'maj7' },
  { intervals: [0, 3, 7, 10], suffix: 'm7' },
  { intervals: [0, 3, 6, 10], suffix: 'm7♭5' },
  { intervals: [0, 3, 6, 9], suffix: 'dim7' },
  { intervals: [0, 4, 7, 9], suffix: '6' },
  { intervals: [0, 3, 7, 9], suffix: 'm6' },
  { intervals: [0, 4, 10], suffix: '7' },
  { intervals: [0, 7], suffix: '5' },
];

const INTERVALS = [
  'Unison',
  'Minor second',
  'Major second',
  'Minor third',
  'Major third',
  'Perfect fourth',
  'Tritone',
  'Perfect fifth',
  'Minor sixth',
  'Major sixth',
  'Minor seventh',
  'Major seventh',
  'Octave',
];

const SHARP_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** Names the chord or interval formed by the held notes, e.g. "C", "Am/C", "Major third". */
export function describeChord(notes: number[]): string | null {
  const sorted = [...new Set(notes)].sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return null;
  const pcs = [...new Set(sorted.map(pitchClass))];
  if (sorted.length === 2) {
    const span = sorted[1] - sorted[0];
    if (span <= 12) return INTERVALS[span];
    if (pcs.length === 1) return 'Octaves';
  }
  if (pcs.length === 1) return 'Octaves';
  const bass = pitchClass(sorted[0]);
  for (const shape of CHORDS) {
    if (shape.intervals.length !== pcs.length) continue;
    for (const root of pcs) {
      const rel = pcs.map((pc) => (pc - root + 12) % 12).sort((a, b) => a - b);
      if (rel.every((v, i) => v === shape.intervals[i])) {
        const name = SHARP_NAMES[root] + shape.suffix;
        return root === bass ? name : `${name}/${SHARP_NAMES[bass]}`;
      }
    }
  }
  return null;
}
