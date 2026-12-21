// The course: units of short lessons. Each lesson is a list of steps: something to
// read, keys to find, a question, a piece to play in the practice screen, an ear test,
// a rhythm to tap, a tune to play back by ear, or a piece to sight-read.
import type { EarDrill } from '../lib/music/generate';
import type { SongDef } from '../lib/music/score';
import type { Guide, SessionConfig } from '../lib/practice/session';
import type { Stage } from './skills';
import { songById } from './songs';

export interface StaffFigure {
  clef: 'treble' | 'bass';
  /** Pitches left to right; an array is a chord. */
  notes: (string | string[])[];
  keyFifths?: number;
}

export type Step =
  | { kind: 'read'; title: string; body: string[]; keys?: number[]; staff?: StaffFigure }
  | {
      kind: 'find';
      title: string;
      body: string;
      targets: number[];
      /** In this order. */
      ordered?: boolean;
      /** All at once, as a chord. */
      chord?: boolean;
    }
  | { kind: 'quiz'; title: string; question: string; staff?: StaffFigure; options: string[]; answer: number; explain: string }
  | {
      kind: 'play';
      title: string;
      body: string;
      song: SongDef;
      config?: Partial<SessionConfig>;
      /** What the screen shows besides the sheet, and the most help the step's stars allow. */
      guide?: Guide;
    }
  | { kind: 'ear'; title: string; body: string; drill: EarDrill; count?: number }
  /** A rhythm level from RHYTHM_LEVELS, read and tapped with the clicks, or heard and tapped back. */
  | { kind: 'tap'; title: string; body: string; level: number; echo?: boolean; count?: number }
  /** A tune length from PLAYBACK_LEVELS. */
  | { kind: 'playback'; title: string; body: string; level: number; count?: number }
  /** A level from SIGHT_LEVELS: a new piece each time. */
  | { kind: 'sight'; title: string; body: string; level: number };

/** Steps that earn stars; a lesson's stars are the fewest earned on any of them. */
export const SCORED: ReadonlySet<Step['kind']> = new Set(['play', 'ear', 'tap', 'playback', 'sight']);

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  steps: Step[];
}

export interface Unit {
  id: string;
  title: string;
  /** The stage of the skills map the unit teaches, which sets how strictly Play mode judges timing. */
  stage: Stage;
  lessons: Lesson[];
}

function ex(id: string, title: string, parts: { rh?: string | string[]; lh?: string | string[]; bpm?: number; time?: [number, number] }): SongDef {
  return { id: `ex-${id}`, title, composer: 'Exercise', level: 1, bpm: parts.bpm ?? 84, time: parts.time ?? [4, 4], rh: parts.rh, lh: parts.lh };
}

function song(id: string): SongDef {
  const s = songById(id);
  if (!s) throw new Error(`Unknown song ${id}`);
  return s;
}

const C_POSITION = [60, 62, 64, 65, 67];

const HOLD_MOVE = ex('hold-move', 'Hold and move', {
  rh: 'E4q@3 D4@2 C4@1 D4@2 | E4@3 E4 E4h | D4q@2 D4 E4@3 D4@2 | C4w@1',
  lh: 'C3w@5 | C3w@5 | G3w@1 | C3w@5',
});

export const UNITS: Unit[] = [
  {
    id: 'keyboard',
    title: 'The keyboard',
    stage: 1,
    lessons: [
      {
        id: 'find-c',
        title: 'Find C',
        summary: 'Use the black keys to find your way around.',
        steps: [
          {
            kind: 'read',
            title: 'Black keys come in groups',
            body: [
              'The black keys come in groups of two and three, all the way along the keyboard.',
              'C is the white key just left of every group of two. Each C sounds like the others, only higher or lower.',
            ],
            keys: [48, 60, 72],
          },
          { kind: 'find', title: 'Press every C', body: 'Press each C on the keyboard, in any order.', targets: [48, 60, 72] },
          {
            kind: 'read',
            title: 'Middle C',
            body: [
              'The C nearest the middle of the piano is called middle C. Most first pieces start there.',
              'On a full-size piano it’s the fourth C from the left, usually right below the maker’s name.',
            ],
            keys: [60],
          },
          { kind: 'find', title: 'Press middle C', body: 'Find middle C and press it.', targets: [60] },
        ],
      },
      {
        id: 'white-keys',
        title: 'The white keys',
        summary: 'Seven letter names that repeat.',
        steps: [
          {
            kind: 'read',
            title: 'Seven letters',
            body: [
              'White keys are named with the letters A to G. After G the names start again at A.',
              'C, D and E sit around each group of two black keys. F, G, A and B sit around each group of three.',
            ],
            keys: [60, 62, 64, 65, 67, 69, 71],
          },
          { kind: 'find', title: 'Find D', body: 'D sits between the two black keys. Press every D.', targets: [50, 62, 74] },
          { kind: 'find', title: 'Find F', body: 'F is just left of the group of three. Press every F.', targets: [53, 65, 77] },
          {
            kind: 'quiz',
            title: 'Quick question',
            question: 'Which white key comes after G?',
            options: ['A', 'H', 'C'],
            answer: 0,
            explain: 'The note names only run from A to G, then start again.',
          },
          {
            kind: 'find',
            title: 'Up to the next C',
            body: 'Play the white keys from middle C up to the next C, one after another.',
            targets: [60, 62, 64, 65, 67, 69, 71, 72],
            ordered: true,
          },
        ],
      },
      {
        id: 'fingers',
        title: 'Fingers and hand position',
        summary: 'Finger numbers and the C position.',
        steps: [
          {
            kind: 'read',
            title: 'Finger numbers',
            body: [
              'Each finger has a number: thumb 1, index 2, middle 3, ring 4, little finger 5. Both hands use the same numbers.',
              'A small number next to a note tells you which finger to use. Keyfall also shows it on the key.',
            ],
          },
          {
            kind: 'read',
            title: 'C position',
            body: [
              'Put your right thumb on middle C and rest the other fingers on D, E, F and G, one finger per key.',
              'Curve your fingers as if you were holding a small ball, and keep your wrist level with the keys.',
            ],
            keys: C_POSITION,
          },
          {
            kind: 'play',
            title: 'Up and down',
            body: 'Play each key as it lights up. The music waits for you.',
            song: ex('five-fingers', 'Up and down', { rh: 'C4q@1 D4@2 E4@3 F4@4 | G4w@5 | G4q@5 F4@4 E4@3 D4@2 | C4w@1' }),
            config: { mode: 'wait' },
          },
        ],
      },
    ],
  },
  {
    id: 'rhythm',
    title: 'Rhythm',
    stage: 1,
    lessons: [
      {
        id: 'beat',
        title: 'The beat',
        summary: 'Quarter notes over a steady pulse.',
        steps: [
          {
            kind: 'read',
            title: 'A steady pulse',
            body: [
              'Music moves over a steady beat, like a ticking clock. The metronome clicks it for you.',
              'A quarter note lasts one beat. In 4/4 time, four beats fill a bar.',
            ],
          },
          {
            kind: 'play',
            title: 'Quarter notes',
            body: 'Play mode keeps time. After one bar of clicks, play each note as it reaches the keys.',
            song: ex('quarters', 'Quarter notes', { rh: 'C4q@1 C4 C4 C4 | D4@2 D4 D4 D4 | E4@3 E4 D4@2 D4 | C4@1 C4 C4h', bpm: 80 }),
            config: { mode: 'play', countIn: true },
          },
        ],
      },
      {
        id: 'long-notes',
        title: 'Long notes',
        summary: 'Half notes and whole notes.',
        steps: [
          {
            kind: 'read',
            title: 'Hold the key',
            body: [
              'A half note lasts two beats and a whole note lasts four. Keep the key down for the full length.',
              'Count the beats in your head while you hold: one, two, three, four.',
            ],
          },
          {
            kind: 'play',
            title: 'Long and short',
            body: 'Watch the length of each falling note: that’s how long to hold it.',
            song: ex('long-notes', 'Long and short', {
              rh: 'C4h@1 E4@3 | G4h@5 E4@3 | D4q@2 E4@3 F4@4 D4@2 | C4w@1 | E4h@3 G4@5 | F4h@4 D4@2 | E4q@3 D4@2 C4@1 D4@2 | C4w@1',
              bpm: 84,
            }),
            config: { mode: 'play', countIn: true },
          },
        ],
      },
      {
        id: 'eighths',
        title: 'Eighth notes and rests',
        summary: 'Half-beat notes and moments of silence.',
        steps: [
          {
            kind: 'read',
            title: 'Two to a beat',
            body: [
              'An eighth note lasts half a beat, so two fit into one beat. Count them as one-and, two-and.',
              'A rest is silence. Lift your hand, but keep counting.',
            ],
          },
          {
            kind: 'play',
            title: 'Quick notes',
            body: 'Start at a slower tempo. Raise it once the notes feel easy.',
            song: ex('eighths', 'Quick notes', {
              rh: 'C4e@1 D4@2 E4q@3 E4e@3 D4@2 C4q@1 | E4e@3 F4@4 G4q@5 rq G4@5 | G4e@5 F4@4 E4@3 D4@2 C4q@1 E4@3 | C4h@1 rh',
              bpm: 80,
            }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
    ],
  },
  {
    id: 'reading',
    title: 'Reading notes',
    stage: 1,
    lessons: [
      {
        id: 'treble',
        title: 'The treble clef',
        summary: 'Notes for the right hand.',
        steps: [
          {
            kind: 'read',
            title: 'Lines and spaces',
            body: [
              'Music is written on five lines called a staff. Notes sit on the lines or in the spaces between them, and higher notes sit higher.',
              'The treble clef is for the right hand. Middle C sits on a short extra line just below the staff.',
            ],
            staff: { clef: 'treble', notes: ['C4', 'D4', 'E4', 'F4', 'G4'] },
          },
          {
            kind: 'quiz',
            title: 'Name the note',
            question: 'Which note is this?',
            staff: { clef: 'treble', notes: ['E4'] },
            options: ['C', 'E', 'G'],
            answer: 1,
            explain: 'E sits on the bottom line of the treble staff.',
          },
          {
            kind: 'quiz',
            title: 'Name the note',
            question: 'And this one?',
            staff: { clef: 'treble', notes: ['G4'] },
            options: ['F', 'G', 'A'],
            answer: 1,
            explain: 'G sits on the second line, the one the treble clef curls around.',
          },
          {
            kind: 'play',
            title: 'Read and play',
            body: 'Follow the sheet music as you play, in time at 80% speed.',
            song: ex('treble-read', 'Read and play', { rh: 'C4q@1 E4@3 G4@5 E4@3 | D4@2 F4@4 E4h@3 | G4q@5 F4@4 E4@3 D4@2 | C4w@1' }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
      {
        id: 'bass',
        title: 'The bass clef',
        summary: 'Notes for the left hand.',
        steps: [
          {
            kind: 'read',
            title: 'The F clef',
            body: [
              'The bass clef is for the left hand. Its two dots sit either side of the F line, so the note on that line is the F below middle C.',
              'In left-hand C position the little finger plays the C below middle C and the thumb plays G.',
            ],
            staff: { clef: 'bass', notes: ['C3', 'D3', 'E3', 'F3', 'G3'] },
          },
          {
            kind: 'quiz',
            title: 'Name the note',
            question: 'Which note is this?',
            staff: { clef: 'bass', notes: ['F3'] },
            options: ['F', 'A', 'D'],
            answer: 0,
            explain: 'The two dots of the bass clef mark the F line.',
          },
          {
            kind: 'quiz',
            title: 'Name the note',
            question: 'And this one?',
            staff: { clef: 'bass', notes: ['C3'] },
            options: ['E', 'C', 'A'],
            answer: 1,
            explain: 'The C below middle C sits in the second space from the bottom.',
          },
          {
            kind: 'play',
            title: 'Left hand',
            body: 'Little finger on C, thumb on G. In time, at 80% speed.',
            song: ex('left-hand', 'Left hand', { lh: 'C3q@5 D3@4 E3@3 F3@2 | G3w@1 | G3q@1 F3@2 E3@3 D3@4 | C3w@5' }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
      {
        id: 'steps-skips',
        title: 'Steps and skips',
        summary: 'Read the distance, not every name.',
        steps: [
          {
            kind: 'read',
            title: 'Steps and skips',
            body: [
              'From a line to the next space is a step: the next key. From one line to the next line is a skip: you jump over a key.',
              'Seeing the distance between notes is quicker than naming each one.',
            ],
            staff: { clef: 'treble', notes: ['C4', 'D4', 'E4', 'G4'] },
          },
          {
            kind: 'quiz',
            title: 'Step or skip?',
            question: 'From the first note to the second, is this a step or a skip?',
            staff: { clef: 'treble', notes: ['E4', 'G4'] },
            options: ['Step', 'Skip'],
            answer: 1,
            explain: 'Both notes sit on lines, so G skips over F.',
          },
          {
            kind: 'quiz',
            title: 'Step or skip?',
            question: 'And here?',
            staff: { clef: 'treble', notes: ['F4', 'G4'] },
            options: ['Step', 'Skip'],
            answer: 0,
            explain: 'F is in a space and G is on the next line up: a step.',
          },
          {
            kind: 'play',
            title: 'Steps and skips',
            body: 'Notice which notes step and which skip, then play them in time at 80% speed.',
            song: ex('steps-skips', 'Steps and skips', { rh: 'C4q@1 E4@3 D4@2 F4@4 | E4@3 G4@5 F4h@4 | E4q@3 C4@1 D4@2 E4@3 | C4w@1' }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
    ],
  },
  {
    id: 'first-songs',
    title: 'First songs',
    stage: 1,
    lessons: [
      {
        id: 'first-mary',
        title: 'Mary Had a Little Lamb',
        summary: 'Your first full song.',
        steps: [
          {
            kind: 'read',
            title: 'Three fingers and a reach',
            body: ['This song uses fingers 1, 2 and 3, with one reach up to G for the little finger.'],
            keys: C_POSITION,
          },
          { kind: 'play', title: 'Learn the notes', body: 'Wait mode: take your time.', song: song('mary-had-a-little-lamb'), config: { mode: 'wait' } },
          {
            kind: 'play',
            title: 'Now in time',
            body: 'Play mode at 80% speed. Keep going even if you miss a note.',
            song: song('mary-had-a-little-lamb'),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
      {
        id: 'first-ode',
        title: 'Ode to Joy',
        summary: 'Beethoven with five fingers.',
        steps: [
          {
            kind: 'read',
            title: 'A famous tune',
            body: ['Beethoven wrote this for an orchestra and choir. It fits under five fingers in C position.'],
            keys: C_POSITION,
          },
          { kind: 'play', title: 'Learn the notes', body: 'Wait mode first.', song: song('ode-to-joy-theme'), config: { mode: 'wait' } },
          {
            kind: 'play',
            title: 'Now in time',
            body: 'Play mode at 80% speed.',
            song: song('ode-to-joy-theme'),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
      {
        id: 'left-alone',
        title: 'Left hand alone',
        summary: 'A familiar tune, an octave lower.',
        steps: [
          {
            kind: 'read',
            title: 'The other hand',
            body: [
              'The left hand usually plays lower notes that support the melody. It’s worth practising on its own.',
              'Fingers are numbered from the thumb in this hand too, so in C position the little finger plays C and the thumb plays G.',
            ],
            keys: [48, 50, 52, 53, 55],
          },
          {
            kind: 'play',
            title: 'Mary, left hand',
            body: 'The same song as before, played by the left hand, in time at 80% speed.',
            song: ex('mary-left', 'Mary, left hand', {
              lh: 'E3q@3 D3@4 C3@5 D3@4 | E3@3 E3 E3h | D3q@4 D3 D3h | E3q@3 G3@1 G3h | E3q@3 D3@4 C3@5 D3@4 | E3@3 E3 E3 E3 | D3@4 D3 E3@3 D3@4 | C3w@5',
              bpm: 96,
            }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
    ],
  },
  {
    id: 'hands-together',
    title: 'Hands together',
    stage: 2,
    lessons: [
      {
        id: 'hold-and-move',
        title: 'One hand holds',
        summary: 'Long notes under a moving melody.',
        steps: [
          {
            kind: 'read',
            title: 'One busy hand at a time',
            body: ['Start with music where one hand is busy and the other holds long notes. Here the left hand holds while the right hand moves.'],
          },
          {
            kind: 'play',
            title: 'Hold and move',
            body: 'Both hands start together on the first note of each bar. Wait mode first.',
            song: HOLD_MOVE,
            config: { mode: 'wait' },
          },
          {
            kind: 'play',
            title: 'Now in time',
            body: 'Play mode at 70% speed. Keep the left hand down for the whole bar.',
            song: HOLD_MOVE,
            config: { mode: 'play', tempo: 0.7, countIn: true },
          },
        ],
      },
      {
        id: 'turns',
        title: 'Taking turns',
        summary: 'Hands that answer each other.',
        steps: [
          {
            kind: 'read',
            title: 'Question and answer',
            body: ['Now the hands take turns: the right hand plays a phrase and the left hand answers it.'],
          },
          {
            kind: 'play',
            title: 'Question and answer',
            body: 'Rest each hand on its keys while the other plays. Play mode at 80% speed, so count through the rests.',
            song: ex('turns', 'Question and answer', {
              rh: 'C4q@1 D4@2 E4h@3 | rw | E4q@3 F4@4 G4h@5 | rw',
              lh: 'rw | G3q@1 F3@2 E3h@3 | rw | E3q@3 D3@4 C3h@5',
            }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
      {
        id: 'together-jingle',
        title: 'Jingle Bells',
        summary: 'Hands together in a real song.',
        steps: [
          {
            kind: 'read',
            title: 'Hands separately first',
            body: ['The left hand changes slowly in this song. Learn the right hand first, then put them together.'],
          },
          {
            kind: 'play',
            title: 'Right hand',
            body: 'The app plays the left hand for you. Play mode at 80% speed.',
            song: song('jingle-bells'),
            config: { mode: 'play', hands: 'R', tempo: 0.8, countIn: true },
          },
          { kind: 'play', title: 'Both hands', body: 'Now both hands, in Wait mode.', song: song('jingle-bells'), config: { mode: 'wait', hands: 'both' } },
          {
            kind: 'play',
            title: 'Both hands in time',
            body: 'Play mode at 70% speed.',
            song: song('jingle-bells'),
            config: { mode: 'play', hands: 'both', tempo: 0.7, countIn: true },
          },
        ],
      },
    ],
  },
  {
    id: 'sharps-flats',
    title: 'Sharps, flats and keys',
    stage: 2,
    lessons: [
      {
        id: 'black-keys',
        title: 'Sharps and flats',
        summary: 'Names for the black keys.',
        steps: [
          {
            kind: 'read',
            title: 'Up or down one key',
            body: [
              'A sharp (♯) raises a note to the very next key on the right. A flat (♭) lowers it to the next key on the left.',
              'So the black key between F and G is both F sharp and G flat.',
            ],
            keys: [66],
          },
          { kind: 'find', title: 'Find F sharp', body: 'Press every F sharp.', targets: [54, 66, 78] },
          { kind: 'find', title: 'Find B flat', body: 'Press every B flat.', targets: [58, 70, 82] },
        ],
      },
      {
        id: 'first-sharp',
        title: 'Your first sharp',
        summary: 'A five-finger position with a black key.',
        steps: [
          {
            kind: 'read',
            title: 'D position',
            body: [
              'Put your right thumb on D. Your middle finger now lands on F sharp, the black key between F and G.',
              'A ♯ in front of a note means play the key just to its right. It lasts until the end of the bar.',
            ],
            keys: [62, 64, 66, 67, 69],
            staff: { clef: 'treble', notes: ['D4', 'E4', 'F#4', 'G4', 'A4'] },
          },
          {
            kind: 'play',
            title: 'D position',
            body: 'Let the middle finger sit a little further in, on the black key. In time, at 80% speed.',
            song: ex('d-position', 'D position', {
              rh: 'D4q@1 E4@2 F#4@3 G4@4 | A4w@5 | A4q@5 G4@4 F#4@3 E4@2 | D4w@1 | F#4q@3 E4@2 D4h@1 | F#4q@3 G4@4 A4h@5 | G4q@4 F#4@3 E4@2 F#4@3 | D4w@1',
            }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
      {
        id: 'key-signatures',
        title: 'Key signatures',
        summary: 'Sharps written once for the whole piece.',
        steps: [
          {
            kind: 'read',
            title: 'Written once',
            body: [
              'When a piece uses the same sharps all the way through, they’re written once at the start of each line. That’s the key signature.',
              'One sharp on the top line means every F is played as F sharp. That’s the key of G major.',
            ],
            staff: { clef: 'treble', notes: ['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5'], keyFifths: 1 },
          },
          {
            kind: 'quiz',
            title: 'Quick question',
            question: 'The key signature has one sharp. Which key do you play for an F?',
            options: ['F', 'F sharp', 'E'],
            answer: 1,
            explain: 'The key signature turns every F into F sharp, unless a natural sign says otherwise.',
          },
          {
            kind: 'play',
            title: 'Minuet in G, first bars',
            body: 'The first eight bars, right hand only. Every F is sharp.',
            song: song('minuet-in-g'),
            config: { mode: 'wait', hands: 'R', loop: { start: 0, end: 24 } },
          },
          {
            kind: 'play',
            title: 'Now in time',
            body: 'The same bars in Play mode, at 70% speed.',
            song: song('minuet-in-g'),
            config: { mode: 'play', hands: 'R', tempo: 0.7, countIn: true, loop: { start: 0, end: 24 } },
          },
        ],
      },
    ],
  },
  {
    id: 'chords',
    title: 'Chords',
    stage: 2,
    lessons: [
      {
        id: 'first-chord',
        title: 'Your first chord',
        summary: 'Three notes at once.',
        steps: [
          {
            kind: 'read',
            title: 'C major',
            body: [
              'A chord is three or more notes played together. Press C, E and G at once with fingers 1, 3 and 5: that’s C major.',
              'Let all three fingers land at the same moment, with a relaxed hand.',
            ],
            keys: [60, 64, 67],
          },
          { kind: 'find', title: 'Play C major', body: 'Hold C, E and G down together.', targets: [60, 64, 67], chord: true },
          {
            kind: 'play',
            title: 'Three chords',
            body: 'Each chord moves only a little from the one before. In time, at 80% speed.',
            song: ex('rh-chords', 'Three chords', {
              rh: 'C4+E4+G4h@135 C4+E4+G4@135 | C4+F4+A4h@135 C4+F4+A4@135 | B3+D4+G4h@125 B3+D4+G4@125 | C4+E4+G4w@135',
              bpm: 76,
            }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
      {
        id: 'lh-chords',
        title: 'Chords in the left hand',
        summary: 'A melody over chords.',
        steps: [
          {
            kind: 'read',
            title: 'Holding up the tune',
            body: ['The left hand often plays chords under a melody. C major and G major alone go with a surprising number of tunes.'],
            keys: [48, 52, 55],
          },
          {
            kind: 'play',
            title: 'Left-hand chords',
            body: 'Left hand alone first, in time at 80% speed.',
            song: ex('lh-chords', 'Left-hand chords', { lh: 'C3+E3+G3w@531 | B2+D3+G3w@521 | C3+E3+G3w@531 | B2+D3+G3h@521 C3+E3+G3h@531', bpm: 76 }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
          {
            kind: 'play',
            title: 'Ode to Joy with chords',
            body: 'The tune you know, over the two chords. Play mode at 70% speed.',
            song: ex('ode-chords', 'Ode to Joy with chords', {
              rh: 'E4q@3 E4 F4@4 G4@5 | G4@5 F4@4 E4@3 D4@2 | C4@1 C4 D4@2 E4@3 | E4q.@3 D4e@2 D4h | E4q@3 E4 F4@4 G4@5 | G4@5 F4@4 E4@3 D4@2 | C4@1 C4 D4@2 E4@3 | D4q.@2 C4e@1 C4h',
              lh: 'C3+E3+G3w@531 | B2+D3+G3w@521 | C3+E3+G3w@531 | B2+D3+G3w@521 | C3+E3+G3w@531 | B2+D3+G3w@521 | C3+E3+G3w@531 | B2+D3+G3h@521 C3+E3+G3h@531',
              bpm: 88,
            }),
            config: { mode: 'play', tempo: 0.7, countIn: true },
          },
        ],
      },
      {
        id: 'broken-chords',
        title: 'Broken chords',
        summary: 'Chord notes one at a time.',
        steps: [
          {
            kind: 'read',
            title: 'One note at a time',
            body: [
              'Play the notes of a chord one after another and you get a broken chord. Many accompaniments are built this way.',
              'Keep your hand in the chord shape and let each finger drop onto its key.',
            ],
          },
          {
            kind: 'play',
            title: 'Flowing left hand',
            body: 'The right hand holds one note per bar. In time, at 80% speed.',
            song: ex('broken', 'Flowing left hand', {
              rh: 'E4w@3 | F4w@4 | D4w@2 | E4w@3',
              lh: 'C3e@5 G3@1 E3@3 G3@1 C3@5 G3@1 E3@3 G3@1 | C3@5 A3@1 F3@2 A3@1 C3@5 A3@1 F3@2 A3@1 | B2@5 G3@1 D3@3 G3@1 B2@5 G3@1 D3@3 G3@1 | C3w@5',
              bpm: 72,
            }),
            config: { mode: 'play', tempo: 0.8, countIn: true },
          },
        ],
      },
    ],
  },
  {
    id: 'musicianship',
    title: 'Practise like a musician',
    stage: 2,
    lessons: [
      {
        id: 'dynamics',
        title: 'Loud, soft and the pedal',
        summary: 'Shape the sound.',
        steps: [
          {
            kind: 'read',
            title: 'Loud and soft',
            body: [
              'How fast you press a key sets how loud it sounds. Music marks this with letters: p for soft, f for loud, mf for in between.',
              'On the on-screen keyboard, tap nearer the front of a key for a louder note. On a MIDI keyboard, just play harder.',
            ],
          },
          {
            kind: 'read',
            title: 'The sustain pedal',
            body: [
              'The right pedal on a piano keeps notes ringing after you let go of the keys.',
              'If your MIDI keyboard has a sustain pedal plugged in, Keyfall uses it too.',
            ],
          },
          {
            kind: 'play',
            title: 'Play softly',
            body: 'The first bars of Silent Night, right hand, at 80% speed. Aim for an even, gentle sound.',
            song: song('silent-night'),
            config: { mode: 'play', hands: 'R', tempo: 0.8, countIn: true, loop: { start: 0, end: 24 } },
          },
        ],
      },
      {
        id: 'practice-tips',
        title: 'How to practise',
        summary: 'Small sections, slow tempo, often.',
        steps: [
          {
            kind: 'read',
            title: 'A little, often',
            body: [
              'Ten minutes every day does more than an hour once a week.',
              'Learn hard pieces a little at a time: loop two bars, play them slowly, then speed up a step at a time.',
              'Practise each hand alone before putting them together. Use Wait mode to learn the notes and Play mode to keep time.',
            ],
          },
          {
            kind: 'quiz',
            title: 'What would you do?',
            question: 'You keep stumbling in bar 5. What’s the best next step?',
            options: ['Play the whole piece again from the start', 'Loop bars 5 and 6 at a slower tempo', 'Skip bar 5 for now'],
            answer: 1,
            explain: 'A short, slow loop fixes the hard spot without spending time on the parts you already know.',
          },
        ],
      },
      {
        id: 'final-piece',
        title: 'A real piece',
        summary: 'Minuet in G, hand by hand.',
        steps: [
          {
            kind: 'read',
            title: 'Three hundred years old',
            body: ['Pianists have learned this minuet for three centuries. Take it one hand at a time, then put the hands together.'],
          },
          {
            kind: 'play',
            title: 'Right hand',
            body: 'Right hand alone, in time at 80% speed.',
            song: song('minuet-in-g'),
            config: { mode: 'play', hands: 'R', tempo: 0.8, countIn: true },
          },
          {
            kind: 'play',
            title: 'Left hand',
            body: 'Left hand alone, in time at 80% speed.',
            song: song('minuet-in-g'),
            config: { mode: 'play', hands: 'L', tempo: 0.8, countIn: true },
          },
          { kind: 'play', title: 'Both hands', body: 'Both hands together in Wait mode.', song: song('minuet-in-g'), config: { mode: 'wait', hands: 'both' } },
          {
            kind: 'play',
            title: 'Both hands in time',
            body: 'Play mode at 70% speed.',
            song: song('minuet-in-g'),
            config: { mode: 'play', hands: 'both', tempo: 0.7, countIn: true },
          },
        ],
      },
    ],
  },
];

export const LESSONS: Lesson[] = UNITS.flatMap((u) => u.lessons);

export function lessonById(id: string): { lesson: Lesson; unit: Unit; index: number } | undefined {
  for (const unit of UNITS) {
    const lesson = unit.lessons.find((l) => l.id === id);
    if (lesson) return { lesson, unit, index: LESSONS.indexOf(lesson) };
  }
  return undefined;
}

/** The first lesson not yet completed. */
export function nextLesson(done: Record<string, unknown>): Lesson | undefined {
  return LESSONS.find((l) => !done[l.id]);
}
