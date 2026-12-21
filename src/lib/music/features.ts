// What a piece asks of the player: its metre, note values, key, accidentals and the
// moves of the hands. The curriculum checks compare these with what a lesson has taught.
import { writtenValues } from './parse';
import type { Hand, Score, ScoreNote, SongDef } from './score';
import { diatonicIndex, isBlackKey, pitchClass } from './theory';

export type Feature =
  | 'four-four'
  | 'three-four'
  | 'two-four'
  | 'six-eight'
  | 'other-metre'
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | 'sixteenth'
  | 'dotted-half'
  | 'dotted-quarter'
  | 'other-value'
  | 'rest'
  | 'eighth-rest'
  | 'tie'
  | 'pickup'
  | 'key-signature'
  | 'accidental'
  | 'black-key'
  | 'both-hands'
  | 'held-under'
  | 'hands-together'
  | 'chord'
  | 'shift'
  | 'thumb-under'
  | 'ledger-near'
  | 'ledger-far'
  | 'forte-piano'
  | 'mezzo'
  | 'hairpin'
  | 'staccato'
  | 'accent'
  | 'slur';

const VALUES: [number, Feature][] = [
  [4, 'whole'],
  [3, 'dotted-half'],
  [2, 'half'],
  [1.5, 'dotted-quarter'],
  [1, 'quarter'],
  [0.5, 'eighth'],
  [0.25, 'sixteenth'],
];

const METRES: Record<string, Feature> = { '4/4': 'four-four', '3/4': 'three-four', '2/4': 'two-four', '6/8': 'six-eight' };

/** Diatonic index of each staff's bottom line: E4 for treble, G2 for bass. */
const BOTTOM: Record<Hand, number> = { R: 30, L: 18 };

/** Ledger notes next to middle C (B3 on the treble staff, C4 and D4 on the bass staff), or further out. Middle C on the treble staff belongs to its first lesson. */
function ledger(n: ScoreNote): Feature | null {
  const pos = diatonicIndex(n.spelling) - BOTTOM[n.hand];
  if (pos >= -1 && pos <= 9) return null;
  if (n.hand === 'R') return pos === -2 ? null : pos === -3 ? 'ledger-near' : 'ledger-far';
  return pos === 10 || pos === 11 ? 'ledger-near' : 'ledger-far';
}

/** Major-scale pitch classes of a key signature. */
function scaleOf(fifths: number): Set<number> {
  const tonic = pitchClass(7 * fifths);
  return new Set([0, 2, 4, 5, 7, 9, 11].map((s) => (tonic + s) % 12));
}

/** A thumb passing under a finger, or a finger crossing over the thumb, between neighbouring notes. */
function crosses(a: ScoreNote, b: ScoreNote): boolean {
  if (!a.finger || !b.finger) return false;
  const step = b.midi - a.midi;
  if (step === 0 || Math.abs(step) > 4) return false;
  const outward = a.hand === 'R' ? step > 0 : step < 0;
  return outward ? a.finger > 1 && a.finger < 5 && b.finger === 1 : a.finger === 1 && b.finger > 1 && b.finger < 5;
}

/** The features of the part a player plays: one hand or both. */
export function featuresOf(def: SongDef, score: Score, hands: Hand[] = ['R', 'L']): Set<Feature> {
  const out = new Set<Feature>();
  out.add(METRES[score.time.join('/')] ?? 'other-metre');
  if (score.pickup > 0) out.add('pickup');
  if (score.keyFifths !== 0) out.add('key-signature');

  for (const hand of hands) {
    const texts = [hand === 'R' ? def.rh : def.lh].flat().filter((t): t is string => Boolean(t));
    for (const text of texts) {
      for (const v of writtenValues(text)) {
        if (v.tie) out.add('tie');
        if (v.rest) out.add(v.dur < 1 ? 'eighth-rest' : 'rest');
        else out.add(VALUES.find(([d]) => Math.abs(d - v.dur) < 1e-6)?.[1] ?? 'other-value');
      }
    }
  }

  const notes = score.notes.filter((n) => hands.includes(n.hand));
  for (const mk of score.marks) {
    if (!hands.includes(mk.hand)) continue;
    if (mk.t === 'dyn') out.add(mk.text.startsWith('m') ? 'mezzo' : 'forte-piano');
    else out.add(mk.t === 'hairpin' ? 'hairpin' : 'slur');
  }
  const scale = scaleOf(score.keyFifths);
  for (const n of notes) {
    if (n.staccato) out.add('staccato');
    if (n.accent) out.add('accent');
    if (isBlackKey(n.midi)) out.add('black-key');
    if (!scale.has(pitchClass(n.midi))) out.add('accidental');
    const l = ledger(n);
    if (l) out.add(l);
  }

  for (const hand of hands) {
    const own = notes.filter((n) => n.hand === hand);
    if (own.length === 0) continue;
    const pitches = own.map((n) => n.midi);
    if (Math.max(...pitches) - Math.min(...pitches) > 7) out.add('shift');
    for (let i = 1; i < own.length; i++) {
      const [a, b] = [own[i - 1], own[i]];
      if (Math.abs(a.start - b.start) < 1e-6) out.add('chord');
      else if (crosses(a, b)) out.add('thumb-under');
    }
  }

  const right = notes.filter((n) => n.hand === 'R');
  const left = notes.filter((n) => n.hand === 'L');
  if (right.length && left.length) {
    out.add('both-hands');
    // One hand holding a note of a half or longer while the other plays under or over it
    // comes before both hands moving at once.
    const pairs = right.flatMap((r) => left.filter((l) => r.start < l.start + l.dur - 1e-6 && l.start < r.start + r.dur - 1e-6).map((l) => [r, l]));
    const held = ([r, l]: ScoreNote[]) => {
      const [outer, inner] = r.dur >= l.dur ? [r, l] : [l, r];
      return outer.dur >= 2 - 1e-6 && outer.start <= inner.start + 1e-6 && inner.start + inner.dur <= outer.start + outer.dur + 1e-6;
    };
    if (pairs.length) out.add(pairs.every(held) ? 'held-under' : 'hands-together');
  }
  return out;
}
