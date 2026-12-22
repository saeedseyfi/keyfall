// Technique as the exams ask for it: five-finger patterns, scales, contrary motion, broken
// and solid triads, arpeggios and the chromatic scale, written out with the usual fingering.
import { BEATS, KEYS, barBeats, degree, durationText, homeOctave, pitchText, type KeyName } from '../lib/music/generate';
import type { Hand, SongDef } from '../lib/music/score';
import { spellMidi } from '../lib/music/theory';

export type TechniqueKind = 'pentascale' | 'scale' | 'contrary' | 'broken-triads' | 'solid-triads' | 'arpeggio' | 'chromatic';

export interface TechniqueSpec {
  kind: TechniqueKind;
  key: KeyName;
  hands: Hand | 'both';
  /** Scales: one or two octaves. Contrary motion and arpeggios: 0 spans a fifth. */
  octaves?: 0 | 1 | 2;
  /** A minor key's harmonic form, with the seventh raised. */
  harmonic?: boolean;
  /** Scales and five-finger patterns move in quarters or eighths. */
  value?: 'q' | 'e';
  bpm: number;
}

interface Written {
  /** A pitch, or the pitches of a chord joined with +. */
  pitch: string;
  beats: number;
  fingers?: string;
}

/** A voice in Keyfall's notation with a bar line wherever a bar fills up. */
function voice(notes: Written[], bar: number): string {
  let at = 0;
  const out: string[] = [];
  for (const n of notes) {
    if (at > 0 && Math.abs(at % bar) < 1e-9) out.push('|');
    out.push(n.pitch + durationText(n.beats) + (n.fingers ? `@${n.fingers}` : ''));
    at += n.beats;
  }
  return out.join(' ');
}

/** Gives the last note the rest of its bar. */
function closeBar(notes: Written[], bar: number): Written[] {
  const before = notes.slice(0, -1).reduce((sum, n) => sum + n.beats, 0);
  const left = bar - (before % bar);
  return [...notes.slice(0, -1), { ...notes[notes.length - 1], beats: left }];
}

/** Fingers for a scale going up from tonic to tonic. */
function scaleFingers(key: KeyName, hand: Hand, octaves: 1 | 2): number[] {
  if (hand === 'L') return octaves === 1 ? [5, 4, 3, 2, 1, 3, 2, 1] : [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1];
  // F major keeps the thumb off B flat.
  const run = key === 'F' ? [1, 2, 3, 4, 1, 2, 3] : [1, 2, 3, 1, 2, 3, 4];
  const top = key === 'F' ? 4 : 5;
  return octaves === 1 ? [...run, top] : [...run, ...run, top];
}

/** The tonic's octave for each hand: inside the staff where the span allows. */
function octaveOf(key: KeyName, hand: Hand, octaves: number): number {
  if (octaves === 2) return hand === 'R' ? (KEYS[key].step <= 3 ? 4 : 3) : 2;
  return homeOctave(hand, key);
}

/** Up and back down: the indices of a run of `n` notes. */
const upAndDown = (n: number) => [...Array.from({ length: n }, (_, i) => i), ...Array.from({ length: n - 1 }, (_, i) => n - 2 - i)];

function scale(spec: TechniqueSpec, hand: Hand, value: number, bar: number): Written[] {
  const octaves = spec.octaves === 2 ? 2 : 1;
  const fingers = scaleFingers(spec.key, hand, octaves);
  const octave = octaveOf(spec.key, hand, octaves);
  const notes = upAndDown(7 * octaves + 1).map((d) => ({
    pitch: pitchText(degree(spec.key, d, octave, spec.harmonic)),
    beats: value,
    fingers: String(fingers[d]),
  }));
  return closeBar(notes, bar);
}

function pentascale(spec: TechniqueSpec, hand: Hand, value: number): Written[] {
  const octave = homeOctave(hand, spec.key);
  const finger = (d: number) => String(hand === 'R' ? d + 1 : 5 - d);
  const run = upAndDown(5).slice(0, -1).map((d) => ({ pitch: pitchText(degree(spec.key, d, octave)), beats: value, fingers: finger(d) }));
  const chord = [0, 2, 4].map((d) => pitchText(degree(spec.key, d, octave))).join('+');
  return [...run, { pitch: pitchText(degree(spec.key, 0, octave)), beats: 1, fingers: finger(0) }, { pitch: chord, beats: 3, fingers: hand === 'R' ? '135' : '531' }];
}

/** C major from middle C in both hands, apart and back. */
function contrary(spec: TechniqueSpec, hand: Hand, value: number, bar: number): Written[] {
  const n = spec.octaves === 0 ? 5 : spec.octaves === 2 ? 15 : 8;
  const fingers = spec.octaves === 0 ? [1, 2, 3, 4, 5] : scaleFingers('C', 'R', spec.octaves === 2 ? 2 : 1);
  const notes = upAndDown(n).map((i) => ({
    pitch: pitchText(degree('C', hand === 'R' ? i : -i, 4)),
    beats: value,
    fingers: String(fingers[i]),
  }));
  return closeBar(notes, bar);
}

/** Triads through their inversions, root position to root position an octave up, and back. */
const TRIADS = [
  [0, 2, 4],
  [2, 4, 7],
  [4, 7, 9],
  [7, 9, 11],
];
const TRIAD_FINGERS: Record<Hand, string[]> = { R: ['135', '125', '135', '135'], L: ['531', '531', '521', '531'] };

function triadOctave(key: KeyName, hand: Hand): number {
  return (KEYS[key].step <= 3 ? 4 : 3) - (hand === 'L' ? 1 : 0);
}

function brokenTriads(spec: TechniqueSpec, hand: Hand): Written[] {
  const octave = triadOctave(spec.key, hand);
  const order = [0, 1, 2, 3, 2, 1, 0];
  const notes: Written[] = [];
  order.forEach((g, i) => {
    const degs = i < 4 ? TRIADS[g] : [...TRIADS[g]].reverse();
    const fingers = i < 4 ? TRIAD_FINGERS[hand][g] : [...TRIAD_FINGERS[hand][g]].reverse().join('');
    degs.forEach((d, j) => notes.push({ pitch: pitchText(degree(spec.key, d, octave)), beats: 1, fingers: fingers[j] }));
  });
  const chord = TRIADS[0].map((d) => pitchText(degree(spec.key, d, octave))).join('+');
  notes.push({ pitch: chord, beats: 3, fingers: TRIAD_FINGERS[hand][0] });
  return notes;
}

function solidTriads(spec: TechniqueSpec, hand: Hand): Written[] {
  const octave = triadOctave(spec.key, hand);
  const order = [0, 1, 2, 3, 2, 1, 0];
  return order.flatMap((g, i) => {
    const chord = { pitch: TRIADS[g].map((d) => pitchText(degree(spec.key, d, octave))).join('+'), beats: i < 6 ? 1 : 4, fingers: TRIAD_FINGERS[hand][g] };
    return i < 6 ? [chord, { pitch: 'r', beats: 1 }] : [chord];
  });
}

function arpeggio(spec: TechniqueSpec, hand: Hand, bar: number): Written[] {
  const octave = homeOctave(hand, spec.key);
  const fifth = spec.octaves === 0;
  const degs = fifth ? [0, 2, 4, 2, 0] : [0, 2, 4, 7, 4, 2, 0];
  const fingers = fifth ? (hand === 'R' ? [1, 3, 5, 3, 1] : [5, 3, 1, 3, 5]) : hand === 'R' ? [1, 2, 3, 5, 3, 2, 1] : [5, 4, 2, 1, 2, 4, 5];
  return closeBar(
    degs.map((d, i) => ({ pitch: pitchText(degree(spec.key, d, octave)), beats: 0.5, fingers: String(fingers[i]) })),
    bar,
  );
}

/** Fingers for the chromatic scale: 3 on the black keys, 1 on the white, 2 where two white keys meet (F and C going up in the right hand, E and B in the left). */
function chromaticFinger(midi: number, hand: Hand, first: boolean): string {
  const pc = midi % 12;
  if ([1, 3, 6, 8, 10].includes(pc)) return '3';
  if (first) return '1';
  if (hand === 'R') return pc === 5 || pc === 0 ? '2' : '1';
  return pc === 4 || pc === 11 ? '2' : '1';
}

function chromatic(hand: Hand, bar: number): Written[] {
  const start = hand === 'R' ? 60 : 48;
  const keys = [...Array.from({ length: 13 }, (_, i) => start + i), ...Array.from({ length: 12 }, (_, i) => start + 11 - i)];
  return closeBar(
    keys.map((m, i) => ({
      // Sharps going up, flats coming down.
      pitch: pitchText(spellMidi(m, i <= 12 ? 0 : -1)),
      beats: 0.5,
      fingers: chromaticFinger(m, hand, i === 0 || i === keys.length - 1),
    })),
    bar,
  );
}

const TITLES: Record<TechniqueKind, string> = {
  pentascale: 'five-finger pattern',
  scale: 'scale',
  contrary: 'scale in contrary motion',
  'broken-triads': 'broken triads',
  'solid-triads': 'solid triads',
  arpeggio: 'arpeggio',
  chromatic: 'chromatic scale',
};

export function techniqueTitle(spec: TechniqueSpec): string {
  if (spec.kind === 'chromatic') return 'Chromatic scale from C';
  const key = spec.kind === 'contrary' ? 'C major' : KEYS[spec.key].label;
  return `${key}${spec.harmonic ? ' harmonic' : ''} ${TITLES[spec.kind]}`;
}

/** A technique exercise as a piece: each hand separately, or both together. */
export function technique(spec: TechniqueSpec): SongDef {
  const time: [number, number] = spec.kind === 'broken-triads' ? [3, 4] : [4, 4];
  const bar = barBeats(time);
  const value = BEATS[spec.value ?? 'e'];
  const hands: Hand[] = spec.hands === 'both' ? ['R', 'L'] : [spec.hands];
  const write = (hand: Hand): string => {
    switch (spec.kind) {
      case 'pentascale':
        return voice(pentascale(spec, hand, value), bar);
      case 'scale':
        return voice(scale(spec, hand, value, bar), bar);
      case 'contrary':
        return voice(contrary(spec, hand, value, bar), bar);
      case 'broken-triads':
        return voice(brokenTriads(spec, hand), bar);
      case 'solid-triads':
        return voice(solidTriads(spec, hand), bar);
      case 'arpeggio':
        return voice(arpeggio(spec, hand, bar), bar);
      case 'chromatic':
        return voice(chromatic(hand, bar), bar);
    }
  };
  const key = spec.kind === 'contrary' || spec.kind === 'chromatic' ? 'C' : spec.key;
  const id = ['tech', spec.kind, key, spec.hands, spec.octaves ?? 1, spec.harmonic ? 'harmonic' : '', spec.value ?? 'e', spec.bpm].filter((p) => p !== '').join('-');
  return {
    id,
    title: techniqueTitle(spec),
    composer: 'Technique',
    level: 1,
    bpm: spec.bpm,
    time,
    key: KEYS[key].fifths,
    rh: hands.includes('R') ? write('R') : undefined,
    lh: hands.includes('L') ? write('L') : undefined,
  };
}

type Hands = TechniqueSpec['hands'];
const ALONE: Hands[] = ['R', 'L'];

/** An exercise and the hands it is played with: each alone, or together. */
export interface TechniqueItem {
  spec: Omit<TechniqueSpec, 'hands'>;
  hands: Hands[];
}

/** The exams' technique by the skill it belongs to on the skills map, at the speeds the skill asks for. */
export interface TechniqueGroup {
  skill: string;
  items: TechniqueItem[];
}

const alone = (keys: KeyName[], spec: Omit<TechniqueSpec, 'hands' | 'key'>): TechniqueItem[] => keys.map((key) => ({ spec: { ...spec, key }, hands: ALONE }));

export const TECHNIQUE_GROUPS: TechniqueGroup[] = [
  { skill: 'tech.five-finger', items: alone(['C'], { kind: 'pentascale', value: 'q', bpm: 80 }) },
  { skill: 'tech.pentascales-a', items: alone(['C', 'G', 'D', 'Am'], { kind: 'pentascale', value: 'q', bpm: 100 }) },
  { skill: 'tech.c-triad', items: [...alone(['C'], { kind: 'broken-triads', bpm: 60 }), ...alone(['C'], { kind: 'solid-triads', bpm: 72 })] },
  { skill: 'tech.pentascales-b', items: alone(['D', 'A', 'F', 'Em', 'Dm'], { kind: 'pentascale', value: 'e', bpm: 60 }) },
  { skill: 'tech.scales-1oct', items: alone(['C', 'G', 'Am', 'Dm'], { kind: 'scale', octaves: 1, value: 'e', bpm: 60 }) },
  {
    skill: 'tech.contrary-1oct',
    items: [
      { spec: { kind: 'contrary', key: 'C', octaves: 0, value: 'e', bpm: 60 }, hands: ['both'] },
      { spec: { kind: 'contrary', key: 'C', octaves: 1, value: 'e', bpm: 60 }, hands: ['both'] },
    ],
  },
  {
    // Triplets at quarter note = 50 are three notes a beat: the bars of three here go at 150.
    skill: 'tech.broken-triads',
    items: [...alone(['C', 'G', 'Am'], { kind: 'broken-triads', bpm: 150 }), ...alone(['C', 'Dm'], { kind: 'arpeggio', octaves: 0, bpm: 58 })],
  },
  {
    skill: 'tech.scales-2oct',
    items: [
      ...alone(['C', 'G', 'F', 'Am', 'Em', 'Dm'], { kind: 'scale', octaves: 2, value: 'e', bpm: 69 }),
      ...alone(['Am', 'Em', 'Dm'], { kind: 'scale', octaves: 2, harmonic: true, value: 'e', bpm: 69 }),
    ],
  },
  { skill: 'tech.contrary-2oct', items: [{ spec: { kind: 'contrary', key: 'C', octaves: 2, value: 'e', bpm: 69 }, hands: ['both'] }] },
  { skill: 'tech.chromatic', items: alone(['C'], { kind: 'chromatic', value: 'e', bpm: 69 }) },
  { skill: 'tech.arpeggios', items: alone(['G', 'Am'], { kind: 'arpeggio', octaves: 1, bpm: 58 }) },
  { skill: 'tech.triads-l1', items: [...alone(['C', 'G', 'F', 'Am', 'Em', 'Dm'], { kind: 'broken-triads', bpm: 150 }), ...alone(['C', 'G', 'F', 'Am', 'Em', 'Dm'], { kind: 'solid-triads', bpm: 100 })] },
];

let byId: Map<string, SongDef> | null = null;

const ACCIDENTALS = '-accidentals';

/** The same exercise with its sharps and flats written as accidentals, for before key signatures are taught. */
export function withAccidentals(def: SongDef): SongDef {
  return { ...def, id: def.id + ACCIDENTALS, key: 0 };
}

/** Ids of a group's exercises, by the skill it belongs to. */
export function techniqueIds(skill: string): string[] {
  const group = TECHNIQUE_GROUPS.find((g) => g.skill === skill);
  if (!group) throw new Error(`No technique for ${skill}`);
  return group.items.flatMap((item) => item.hands.map((hands) => technique({ ...item.spec, hands }).id));
}

/** A technique exercise from the groups by its id, as the practice screen's route names it. */
export function techniqueById(id: string): SongDef | undefined {
  if (!byId) {
    byId = new Map();
    for (const group of TECHNIQUE_GROUPS) {
      for (const item of group.items) {
        for (const hands of item.hands) {
          const def = technique({ ...item.spec, hands });
          byId.set(def.id, def);
        }
      }
    }
  }
  const written = id.endsWith(ACCIDENTALS);
  const def = byId.get(written ? id.slice(0, -ACCIDENTALS.length) : id);
  return def && written ? withAccidentals(def) : def;
}
