// What each unit of the course asks a player to prove before the next one opens. A proof
// stands for skills of the map (skills.ts) and names the activities that show them; `after`
// is the lesson that teaches them. The rules are in lib/journey.ts.
import { UNITS, type Unit } from './course';
import { techniqueIds } from './technique';

export interface Proof {
  id: string;
  title: string;
  /** Skills of the map it shows. */
  skills: string[];
  /** Activities that show it, taken in turn. */
  items: string[];
  /** The lesson it opens with. */
  after: string;
}

export interface UnitPath {
  unit: Unit;
  proofs: Proof[];
  /** Pieces to choose from, and how many of them to learn. */
  pieces: string[];
  learn: number;
  /** The last lesson a piece needs: pieces open with it. */
  piecesAfter: string;
}

type Spec = [id: string, title: string, after: string, items: string[], skills: string[]];

function path(unitId: string, specs: Spec[], pieces: string[] = [], learn = pieces.length, piecesAfter?: string): UnitPath {
  const unit = UNITS.find((u) => u.id === unitId);
  if (!unit) throw new Error(`Unknown unit ${unitId}`);
  return {
    unit,
    proofs: specs.map(([id, title, after, items, skills]) => ({ id, title, after, items, skills })),
    pieces,
    learn,
    piecesAfter: piecesAfter ?? unit.lessons[unit.lessons.length - 1].id,
  };
}

/** Pentascales before key signatures are taught: their sharps are written in. */
const PENTASCALES = techniqueIds('tech.pentascales-a').map((id) => (/-(G|D)-/.test(id) ? `${id}-accidentals` : id));

export const PATH: UnitPath[] = [
  path('keyboard', [
    ['white-keys', 'Find any white key', 'white-keys', ['keys-white'], ['read.black-groups', 'read.white-keys', 'theory.alphabet']],
    ['steady-beat', 'Keep a steady beat', 'beat', ['tap-0'], ['rhythm.pulse', 'ear.pulse']],
    ['high-low', 'Hear higher from lower', 'beat', ['ear-high-low'], ['ear.high-low']],
  ]),
  path('rhythm', [
    ['five-right', 'Five fingers, right hand', 'quarter-notes', ['ex-five-fingers'], ['tech.five-finger', 'tech.finger-numbers']],
    ['long-notes', 'Count long notes', 'long-notes', ['tap-1', 'ex-long-notes'], ['rhythm.note-values', 'rhythm.four-four', 'practice.slow-first']],
    ['rests', 'Count rests', 'rests', ['tap-2', 'ex-rests'], ['rhythm.rests']],
  ]),
  path(
    'reading',
    [
      ['treble-notes', 'Read the treble staff, C to G', 'treble', ['notes-treble-c'], ['read.middle-c', 'theory.staff', 'read.treble-c', 'read.steps-skips']],
      ['bass-notes', 'Read the bass staff, C to G', 'bass', ['notes-bass-c'], ['read.bass-c', 'read.grand-staff']],
      ['five-left', 'Five fingers, left hand', 'bass', ['ex-lh-c'], ['tech.five-finger']],
    ],
    ['mary-had-a-little-lamb', 'lightly-row'],
    2,
    'from-staff',
  ),
  path(
    'positions',
    [
      ['landmarks', 'Read from landmark notes', 'landmarks', ['notes-landmarks'], ['read.landmarks', 'read.intervals']],
      ['step-skip', 'Hear a step from a skip', 'landmarks', ['ear-step-skip'], ['ear.step-skip']],
      ['eighths', 'Eighth notes', 'eighths', ['tap-3', 'tap-4'], ['rhythm.eighths', 'sight.rhythm']],
      ['three-beats', 'Three beats in a bar', 'three-four', ['tap-5', 'ex-waltz-long'], ['rhythm.three-four', 'rhythm.dotted-half', 'theory.time-signatures']],
      ['hold-move', 'Hold with one hand, move with the other', 'hands-separately', ['ex-hold-move'], ['practice.hands-separately', 'tech.hold-under']],
    ],
    ['hot-cross-buns'],
    1,
    'eighths',
  ),
  path(
    'touch',
    [
      ['joined-short', 'Legato and staccato', 'legato-staccato', ['ex-touches'], ['tech.legato', 'tech.staccato', 'expr.articulation']],
      ['hear-touch', 'Hear smooth from detached', 'legato-staccato', ['ear-articulation'], ['ear.loud-smooth']],
      ['echoes', 'Loud and quiet', 'loud-soft', ['ex-echo'], ['tech.touch', 'expr.f-p']],
      ['play-back-3', 'Play back a tune on three notes', 'by-ear', ['playback-0'], ['ear.playback-3']],
    ],
    ['aunt-rhody'],
    1,
    'loud-soft',
  ),
  path(
    'black-keys',
    [
      ['black-keys', 'Find any sharp or flat', 'half-steps', ['keys-black'], ['theory.half-whole', 'theory.sharps-flats', 'tech.black-keys']],
      ['pentascales', 'Five-finger patterns: C, G, D, A minor', 'pentascales', PENTASCALES, ['theory.pentascale', 'tech.pentascales-a', 'read.accidentals']],
      ['major-minor', 'Hear major from minor', 'pentascales', ['ear-major-minor'], ['ear.major-minor']],
      ['around-c', 'Read around middle C', 'positions', ['notes-ledger-c'], ['read.positions-a', 'read.ledger-c']],
      ['c-triad', 'The C triad, broken and solid', 'triads', techniqueIds('tech.c-triad'), ['theory.triads', 'tech.c-triad']],
    ],
    ['twinkle'],
    1,
    'positions',
  ),
  path(
    'practising',
    [
      ['tricky-bars', 'Fix a hard spot by looping it', 'practice-loop', ['ex-tricky'], ['practice.loop', 'practice.accurate-reps', 'practice.tempo-steps']],
      ['clap-back', 'Play back a rhythm', 'clap-back', ['echo-3'], ['ear.clapback']],
      ['sight-first', 'Sight-read, one hand', 'clap-back', ['sight-0', 'sight-1'], ['sight.steps', 'sight.keep-going']],
    ],
    ['old-macdonald'],
    1,
    'practice-loop',
  ),
  path(
    'together',
    [
      ['together', 'Both hands moving', 'hands-together', ['ex-together'], ['tech.hands-together', 'read.hands-together']],
      ['shared', 'A tune shared between the hands', 'turns-between', ['ex-shared', 'ex-g-position'], ['read.hands-split', 'read.positions-b']],
      ['phrases', 'Joined phrases that breathe', 'phrases', ['ex-phrases'], ['expr.slurs']],
      ['sight-both', 'Sight-read, hands in turn', 'phrases', ['sight-2'], ['sight.prep-b', 'sight.initial']],
    ],
    ['mary-both-hands', 'when-the-saints'],
    1,
    'hands-together',
  ),
  path(
    'scales',
    [
      ['scales', 'Scales, one octave: C, G, A minor, D minor', 'thumb-under', techniqueIds('tech.scales-1oct'), ['tech.thumb-under', 'tech.scales-1oct', 'theory.major-scale', 'read.key-signatures']],
      ['contrary', 'Contrary motion in C', 'contrary', techniqueIds('tech.contrary-1oct'), ['tech.contrary-1oct']],
      ['more-pentascales', 'Five-finger patterns: D, A, F, E minor, D minor', 'contrary', techniqueIds('tech.pentascales-b'), ['tech.pentascales-b']],
      ['broken-triads', 'Broken triads and arpeggios', 'inversions', techniqueIds('tech.broken-triads'), ['tech.broken-triads', 'theory.inversions']],
      ['two-three', 'Hear two beats from three', 'ties-pickups', ['ear-metre'], ['ear.metre']],
      ['ties', 'Ties and upbeats', 'ties-pickups', ['ex-ties', 'ex-upbeat'], ['rhythm.ties', 'rhythm.pickup']],
    ],
    ['we-wish-you', 'minuet-in-g'],
    1,
  ),
  path(
    'expression',
    [
      ['levels', 'Four levels of loudness', 'mezzo', ['ex-levels'], ['expr.mf-mp', 'expr.accents']],
      ['growing', 'Grow and fade', 'hairpins', ['ex-hairpins'], ['expr.hairpins']],
      ['balance', 'Bring out the tune', 'hairpins', ['ex-balance'], ['tech.balance']],
      ['what-changed', 'Hear what changed', 'ear-minor', ['ear-change', 'ear-dynamics'], ['ear.pitch-change', 'ear.changes']],
      ['play-back-minor', 'Play back a tune, minor too', 'ear-minor', ['playback-1'], ['ear.playback-minor', 'create.by-ear']],
    ],
    ['aura-lee'],
    1,
    'hairpins',
  ),
  path(
    'grade-reading',
    [
      ['dotted', 'Dotted quarter notes', 'dotted-quarter', ['tap-6', 'echo-6'], ['rhythm.dotted-quarter', 'ear.clapback-dotted']],
      ['wide-notes', 'Read on and off the staff', 'ledger-lines', ['notes-wide'], ['read.wide-range', 'read.any-position']],
    ],
    ['ode-to-joy-theme', 'london-bridge', 'au-clair-de-la-lune', 'frere-jacques', 'row-your-boat', 'yankee-doodle', 'jingle-bells', 'ode-to-joy', 'silent-night', 'greensleeves'],
    2,
    'ledger-lines',
  ),
  path(
    'grade-technique',
    [
      ['two-octaves', 'Scales, two octaves', 'minor-keys', techniqueIds('tech.scales-2oct'), ['tech.scales-2oct', 'theory.harmonic-minor']],
      ['arpeggios', 'Arpeggios', 'arpeggios', techniqueIds('tech.arpeggios'), ['tech.arpeggios']],
      ['chromatic', 'The chromatic scale', 'arpeggios', techniqueIds('tech.chromatic'), ['tech.chromatic']],
      ['all-triads', 'Triads in six keys', 'arpeggios', techniqueIds('tech.triads-l1'), ['tech.triads-l1']],
      ['scale-together', 'Scales with both hands', 'together-scales', ['tech-scale-C-both-1-e-60', 'tech-contrary-C-both-2-e-69'], ['tech.scale-hands-together', 'tech.contrary-2oct']],
    ],
    ['canon-in-c'],
    1,
  ),
  path(
    'grade',
    [
      ['thirds', 'Hear thirds', 'thirds', ['ear-thirds'], ['ear.thirds']],
      ['play-back-5', 'Play back a tune on five notes', 'thirds', ['playback-2'], ['ear.playback-5']],
      ['sight-grade', 'Sight-read at Grade 1', 'sight-grade', ['sight-3'], ['sight.grade-1', 'sight.level-1']],
    ],
    ['ode-to-joy', 'silent-night', 'greensleeves', 'minuet-in-g', 'canon-in-c', 'jingle-bells'],
    3,
    'phrasing',
  ),
];

/** Pieces beyond Grade 1, open once the path is done. */
export const BEYOND = ['happy-birthday', 'fur-elise', 'prelude-in-c'];

export const PROOFS: Proof[] = PATH.flatMap((u) => u.proofs);

export function proofById(id: string): Proof | undefined {
  return PROOFS.find((p) => p.id === id);
}

export function pathOf(unitId: string): UnitPath | undefined {
  return PATH.find((u) => u.unit.id === unitId);
}

/** The unit whose proofs or pieces an activity belongs to: the first that asks for it. */
export function unitAsking(activityId: string): UnitPath | undefined {
  return PATH.find((u) => u.pieces.includes(activityId) || u.proofs.some((p) => p.items.includes(activityId)));
}
