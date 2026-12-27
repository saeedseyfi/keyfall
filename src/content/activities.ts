// Everything a player can be asked to do on the piano, each under one id: exercises and
// pieces to play, keys to find, notes to read, rhythms, ear questions, tunes to play back and
// sight-reading. The path (path.ts) asks for them, and progress is kept by these ids.
import type { EarDrill } from '../lib/music/generate';
import type { SongDef } from '../lib/music/score';
import { exerciseById } from './course';
import { EAR_DRILLS, PLAYBACK_LEVELS, RHYTHM_LEVELS, SIGHT_LEVELS } from './drills';
import { ownById } from './own';
import { songById } from './songs';
import { techniqueById } from './technique';

export type Activity = { id: string; title: string } & (
  | { kind: 'play'; song: SongDef; sort: 'piece' | 'exercise' | 'technique' }
  /** A key named, to find on the piano in any octave. */
  | { kind: 'keys'; keys: { midi: number; name: string }[] }
  /** A note on the staff, to play in its own octave. */
  | { kind: 'notes'; treble: number[]; bass: number[] }
  | { kind: 'tap'; level: number; echo: boolean }
  | { kind: 'ear'; drill: EarDrill }
  | { kind: 'playback'; level: number }
  | { kind: 'sight'; level: number }
);

const WHITE = [
  [60, 'C'],
  [62, 'D'],
  [64, 'E'],
  [65, 'F'],
  [67, 'G'],
  [69, 'A'],
  [71, 'B'],
] as const;
const BLACK = [
  [61, 'C♯'],
  [63, 'E♭'],
  [66, 'F♯'],
  [68, 'G♯'],
  [70, 'B♭'],
  [61, 'D♭'],
  [63, 'D♯'],
  [66, 'G♭'],
  [68, 'A♭'],
  [70, 'A♯'],
] as const;

const keys = (list: readonly (readonly [number, string])[]) => list.map(([midi, name]) => ({ midi, name }));

const DRILLS: Activity[] = [
  { id: 'keys-white', kind: 'keys', title: 'White keys by name', keys: keys(WHITE) },
  { id: 'keys-black', kind: 'keys', title: 'Sharps and flats by name', keys: keys(BLACK) },
  { id: 'notes-treble-c', kind: 'notes', title: 'Treble notes, C to G', treble: [60, 62, 64, 65, 67], bass: [] },
  { id: 'notes-bass-c', kind: 'notes', title: 'Bass notes, C to G', treble: [], bass: [48, 50, 52, 53, 55] },
  { id: 'notes-landmarks', kind: 'notes', title: 'Landmark notes', treble: [60, 64, 67, 69, 71, 72], bass: [48, 52, 53, 57, 59, 60] },
  { id: 'notes-ledger-c', kind: 'notes', title: 'Around middle C', treble: [57, 59, 60, 62], bass: [57, 59, 60, 62] },
  { id: 'notes-wide', kind: 'notes', title: 'Notes on and off the staff', treble: [57, 59, 60, 65, 69, 72, 74, 76, 77, 79, 81], bass: [40, 41, 43, 45, 47, 50, 53, 57, 60, 62] },
  ...RHYTHM_LEVELS.flatMap((l, level): Activity[] => [
    { id: `tap-${level}`, kind: 'tap', title: l.label, level, echo: false },
    { id: `echo-${level}`, kind: 'tap', title: `${l.label}, played back`, level, echo: true },
  ]),
  ...EAR_DRILLS.map(({ drill, label }): Activity => ({ id: `ear-${drill}`, kind: 'ear', title: label, drill })),
  ...PLAYBACK_LEVELS.map((l, level): Activity => ({ id: `playback-${level}`, kind: 'playback', title: l.label, level })),
  ...SIGHT_LEVELS.map((l, level): Activity => ({ id: `sight-${level}`, kind: 'sight', title: l.label, level })),
];

const byId = new Map(DRILLS.map((a) => [a.id, a]));
/** The player's own pieces, which can change. */
const own = new WeakMap<SongDef, Activity>();

export function activityById(id: string): Activity | undefined {
  const mine = ownById(id);
  if (mine) {
    if (!own.has(mine)) own.set(mine, { id, kind: 'play', title: mine.title, song: mine, sort: 'piece' });
    return own.get(mine);
  }
  let a = byId.get(id);
  if (!a) {
    const song = songById(id);
    const drill = song ? undefined : (techniqueById(id) ?? exerciseById(id));
    if (song) a = { id, kind: 'play', title: song.title, song, sort: 'piece' };
    else if (drill) a = { id, kind: 'play', title: drill.title, song: drill, sort: id.startsWith('tech-') ? 'technique' : 'exercise' };
    if (a) byId.set(id, a);
  }
  return a;
}

/** What an activity counts as in a test: ABRSM marks pieces, technique, reading, and ear and rhythm apart. */
export type Part = 'piece' | 'technique' | 'reading' | 'ear';

export function partOf(a: Activity): Part {
  if (a.kind === 'play') return a.sort === 'technique' ? 'technique' : 'piece';
  return a.kind === 'keys' || a.kind === 'notes' || a.kind === 'sight' ? 'reading' : 'ear';
}
