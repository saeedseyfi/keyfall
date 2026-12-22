// The course: units of short lessons, played on the player's own piano. Each lesson is a list
// of steps: something to read or film, keys to find, a question, a piece to play with help or
// for real, an ear test, a rhythm to tap, a tune to play back by ear, or a piece to sight-read.
import type { EarDrill, KeyName } from '../lib/music/generate';
import type { SongDef } from '../lib/music/score';
import type { Guide, SessionConfig } from '../lib/practice/session';
import type { View } from '../lib/video/views';
import type { Stage } from './skills';
import { songById } from './songs';
import { type TechniqueSpec, technique, withAccidentals } from './technique';

export interface StaffFigure {
  clef: 'treble' | 'bass';
  /** Pitches left to right; an array is a chord. */
  notes: (string | string[])[];
  keyFifths?: number;
}

export type Step =
  | { kind: 'read'; title: string; body: string[]; keys?: number[]; staff?: StaffFigure; /** What the step has the player film for Keyfall to check. */ look?: View }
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
      /** Played for real: recorded, read and reported on. */
      real?: boolean;
    }
  | { kind: 'ear'; title: string; body: string; drill: EarDrill; count?: number }
  /** A rhythm level from RHYTHM_LEVELS, read and tapped with the clicks, or heard and tapped back. */
  | { kind: 'tap'; title: string; body: string; level: number; echo?: boolean; count?: number }
  /** A tune length from PLAYBACK_LEVELS. */
  | { kind: 'playback'; title: string; body: string; level: number; count?: number }
  /** A level from SIGHT_LEVELS: a new piece each time. */
  | { kind: 'sight'; title: string; body: string; level: number }
  /** Making music up over chords I and V: a tune of `bars` bars in a five-finger position, or an answer to a question. */
  | { kind: 'improvise'; title: string; body: string; key: KeyName; bars?: number; answer?: boolean };

/** Steps that earn stars; a lesson's stars are the fewest earned on any of them. */
export const SCORED: ReadonlySet<Step['kind']> = new Set(['play', 'ear', 'tap', 'playback', 'sight', 'improvise']);

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  /** Skills of the skills map this lesson teaches; each is taught once in the course. */
  teaches: string[];
  /** Skills taught before that this lesson practises again. */
  reviews?: string[];
  steps: Step[];
}

function unit(id: string, title: string, stage: Stage, lessons: Lesson[]): Unit {
  return { id, title, stage, lessons };
}

export interface Unit {
  id: string;
  title: string;
  /** The stage of the skills map the unit teaches, which sets how strictly Play mode judges timing. */
  stage: Stage;
  lessons: Lesson[];
}

function ex(
  id: string,
  title: string,
  parts: { rh?: string | string[]; lh?: string | string[]; bpm?: number; time?: [number, number]; key?: number; pickup?: number },
): SongDef {
  const { rh, lh, bpm = 84, time = [4, 4], key, pickup } = parts;
  return { id: `ex-${id}`, title, composer: 'Exercise', level: 1, bpm, time, key, pickup, rh, lh };
}

function song(id: string): SongDef {
  const s = songById(id);
  if (!s) throw new Error(`Unknown song ${id}`);
  return s;
}

/** An exercise from the exams' technique, with its sharps and flats written as accidentals before key signatures are taught. */
function tech(spec: TechniqueSpec, accidentals = false): SongDef {
  const def = technique(spec);
  return accidentals ? withAccidentals(def) : def;
}

type Read = Extract<Step, { kind: 'read' }>;

const read = (title: string, body: string | string[], more: Partial<Read> = {}): Step => ({ kind: 'read', title, body: [body].flat(), ...more });
const find = (title: string, body: string, targets: number[], more: { ordered?: boolean; chord?: boolean } = {}): Step => ({ kind: 'find', title, body, targets, ...more });
const quiz = (title: string, question: string, options: string[], answer: number, explain: string, staff?: StaffFigure): Step =>
  staff ? { kind: 'quiz', title, question, options, answer, explain, staff } : { kind: 'quiz', title, question, options, answer, explain };

interface PlayOptions {
  tempo?: number;
  hands?: SessionConfig['hands'];
  guide?: Guide;
  real?: boolean;
}

function play(mode: 'wait' | 'play', title: string, body: string, song: SongDef, { tempo, hands, guide = 'notes', real }: PlayOptions): Step {
  const config: Partial<SessionConfig> = { mode };
  if (tempo) config.tempo = tempo;
  if (hands) config.hands = hands;
  return { kind: 'play', title, body, song, config, guide, ...(real && { real }) };
}
/** The music waits for each note. */
const wait = (title: string, body: string, song: SongDef, o: PlayOptions = {}) => play('wait', title, body, song, o);
/** The music keeps time. */
const inTime = (title: string, body: string, song: SongDef, o: PlayOptions = {}) => play('play', title, body, song, o);
/** Once through from the sheet, recorded. */
const forReal = (title: string, body: string, song: SongDef) => play('play', title, body, song, { guide: 'sheet', real: true });
const ear = (title: string, body: string, drill: EarDrill): Step => ({ kind: 'ear', title, body, drill });
const tap = (title: string, body: string, level: number, echo = false): Step => ({ kind: 'tap', title, body, level, echo });
const playback = (title: string, body: string, level: number): Step => ({ kind: 'playback', title, body, level });
const sight = (title: string, body: string, level: number): Step => ({ kind: 'sight', title, body, level });
const improvise = (title: string, body: string, key: KeyName, more: { bars?: number; answer?: boolean } = {}): Step => ({ kind: 'improvise', title, body, key, ...more });
const lesson = (id: string, title: string, summary: string, teaches: string[], steps: Step[], reviews?: string[]): Lesson =>
  reviews ? { id, title, summary, teaches, reviews, steps } : { id, title, summary, teaches, steps };

const LIGHTS: PlayOptions = { guide: 'lights' };
const SHEET: PlayOptions = { guide: 'sheet' };

const HOLD_MOVE = ex('hold-move', 'Hold and move', {
  rh: 'E4q@3 D4@2 C4@1 D4@2 | E4@3 E4 E4h | D4q@2 D4 E4@3 D4@2 | C4w@1',
  lh: 'C3w@5 | C3w@5 | G3w@1 | C3w@5',
});
const FIVE = ex('five-fingers', 'Up and down', { rh: 'C4q@1 D4@2 E4@3 F4@4 | G4w@5 | G4q@5 F4@4 E4@3 D4@2 | C4w@1' });
const LONG = ex('long-notes', 'Long notes', { rh: 'E4h@3 D4@2 | C4h@1 D4@2 | E4q@3 F4@4 G4h@5 | C4w@1' });
const RESTS = ex('rests', 'Rest and go', { rh: 'C4q@1 D4@2 E4@3 rq | E4q@3 D4@2 C4@1 rq | C4q@1 E4@3 G4h@5 | G4q@5 E4@3 C4h@1' });
const STEPS = ex('steps-skips', 'Steps and skips', { rh: 'C4q@1 E4@3 D4@2 F4@4 | E4q@3 G4@5 E4h@3 | D4q@2 F4@4 E4@3 D4@2 | C4w@1' });
const TURNS = ex('turns', 'Taking turns', { rh: 'C4q@1 D4@2 E4@3 F4@4 | G4w@5 | rw | rw', lh: 'rw | rw | G3q@1 F3@2 E3@3 D3@4 | C3w@5' });
const FIFTHS = ex('fifths', 'Two at once', { rh: 'C4q@1 E4@3 G4@5 E4@3 | C4+E4h@13 C4+G4@15 | D4q@2 F4@4 E4@3 D4@2 | C4+G4w@15' });
const MARCH = ex('march', 'March', { time: [2, 4], rh: 'C4q@1 E4@3 | G4h@5 | F4q@4 D4@2 | E4h@3 | E4q@3 F4@4 | G4q@5 E4@3 | D4q@2 E4@3 | C4h@1' });
const TOUCHES = ex('touches', 'Both touches', { rh: "(C4q@1 D4@2 E4@3 F4@4) | G4q@5' E4@3' C4h@1 | (D4q@2 E4@3 F4@4 G4@5) | C4q@1' G4@5' C4h@1" });
const ECHO = ex('echo', 'Echoes', { rh: '!f C4q@1 E4@3 G4h@5 | !p C4q@1 E4@3 G4h@5 | !f G4q@5 F4@4 E4@3 D4@2 | !p C4w@1' });
const D_POSITION = ex('d-position', 'D position', { rh: 'D4q@1 E4@2 F#4@3 G4@4 | A4h@5 F#4@3 | G4q@4 F#4@3 E4@2 F#4@3 | D4w@1' });
const SHIFT = ex('shift', 'C and G positions', {
  rh: 'C4q@1 D4@2 E4@3 F4@4 | G4h@5 rh | G4q@1 A4@2 B4@3 C5@4 | D5h@5 rh | D5q@5 C5@4 B4@3 A4@2 | G4h@1 rh | G4q@5 F4@4 E4@3 D4@2 | C4w@1',
});
const TRICKY = ex('tricky', 'Thirds', { rh: 'C4q@1 E4@3 G4@5 E4@3 | F4q@4 D4@2 E4@3 C4@1 | D4q@2 F4@4 E4@3 G4@5 | C4w@1' });
const TOGETHER = ex('together', 'Both hands moving', {
  rh: 'E4q@3 D4@2 C4h@1 | E4q@3 F4@4 G4h@5 | G4q@5 F4@4 E4@3 D4@2 | C4w@1',
  lh: 'C3h@5 G3@1 | C3h@5 E3@3 | G3q@1 F3@2 E3@3 D3@4 | C3w@5',
});
const G_POSITION = ex('g-position', 'G position', {
  rh: 'G4q@1 A4@2 B4@3 C5@4 | D5h@5 B4@3 | C5q@4 B4@3 A4@2 B4@3 | G4w@1',
  lh: 'G2w@5 | G2w@5 | D3w@1 | G2w@5',
});
const PHRASES = ex('phrases', 'Phrases', { rh: '(C4q@1 D4@2 E4@3 F4@4 | G4h@5) (E4q@3 C4@1) | (D4q@2 E4@3 F4@4 D4@2 | C4w@1)' });
const IN_G = ex('in-g', 'In G major', { key: 1, rh: 'G4q@4 F#4@3 E4@2 D4@1 | E4q@2 F#4@3 G4h@4 | A4q@5 G4@4 F#4@3 E4@2 | D4w@1' });
const I_V = ex('i-v', 'Chords I and V', {
  rh: 'E4q@3 G4@5 E4h@3 | D4q@2 G4@5 D4h@2 | E4q@3 D4@2 C4@1 E4@3 | D4h@2 C4@1',
  lh: 'C3+E3+G3w@531 | B2+D3+G3w@531 | C3+E3+G3w@531 | B2+D3+G3h@531 C3+E3+G3@531',
});
const UPBEAT = ex('upbeat', 'Upbeat waltz', { time: [3, 4], pickup: 1, rh: 'G4q@5 | E4h@3 F4q@4 | G4h@5 E4q@3 | D4h@2 E4q@3 | C4h.@1' });
const LEVELS = ex('levels', 'Four levels', { rh: '!p C4q@1 D4@2 E4@3 F4@4 | !mp G4w@5 | !mf G4q@5 F4@4 E4@3 D4@2 | !f C4w@1' });
const HAIRPINS = ex('hairpins', 'Growing and fading', { rh: '!p !< C4q@1 D4@2 E4@3 F4@4 | !f G4w@5 | !> G4q@5 F4@4 E4@3 D4@2 | !p C4w@1' });
const BALANCE = ex('balance', 'Tune and chords', {
  rh: '!mf E4q@3 D4@2 C4@1 D4@2 | E4q@3 E4@3 E4h@3 | D4q@2 D4@2 E4@3 D4@2 | C4w@1',
  lh: '!p C3+G3w@51 | C3+G3w@51 | D3+G3w@41 | C3+G3w@51',
});

export const UNITS: Unit[] = [
  unit('keyboard', 'The keyboard and the beat', 1, [
    lesson('find-c', 'Sit, then find C', 'How to sit, and the black keys as a map.', ['tech.posture', 'read.black-groups', 'practice.rest'], [
      read(
        'Sitting at the piano',
        [
          'Sit facing middle C, on the front half of the bench, with your feet flat on the floor.',
          'Move the bench so your forearms are level with the keys and your elbows are a little in front of your body. Film yourself from the side and Keyfall checks it.',
        ],
        { look: 'body' },
      ),
      read('Black keys come in groups', 'The black keys come in groups of two and three, all along the keyboard. They are your map: every white key is named by where it sits beside them.', {
        keys: [61, 63, 66, 68, 70],
      }),
      find('Groups of two', 'Press both black keys of every group of two.', [49, 51, 61, 63, 73, 75]),
      find('Groups of three', 'Now press the black keys of the groups of three around the middle.', [54, 56, 58, 66, 68, 70]),
      read('C sits by the twos', 'C is the white key just left of each group of two black keys.', { keys: [48, 60, 72] }),
      find('Press every C', 'Press each C, in any order.', [48, 60, 72]),
      read('Breaks', [
        'Short spells of practice with breaks between them work better than long ones. Stand up and shake your arms out every twenty minutes or so.',
        'Playing should never hurt. If anything aches, stop and tell your teacher.',
      ]),
    ]),
    lesson('white-keys', 'Seven letters', 'The musical alphabet on the white keys.', ['theory.alphabet', 'read.white-keys'], [
      read('The musical alphabet', [
        'Music uses seven letters, A B C D E F G. After G it starts again at A.',
        'Going up the keyboard the letters run forwards; going down they run backwards: G F E D C B A.',
      ]),
      quiz('Quick question', 'Which letter comes after G?', ['A', 'H', 'F'], 0, 'The letters only run from A to G, then start again at A.'),
      quiz('Going down', 'Going down from C, which letter comes next?', ['D', 'B', 'A'], 1, 'Going down, the letters run backwards: C, B, A, G.'),
      read('White key names', ['C, D and E sit around each group of two black keys, with D between them.', 'F, G, A and B sit around each group of three.'], {
        keys: [60, 62, 64, 65, 67, 69, 71],
      }),
      find('Find every D', 'D sits between the two black keys. Press every D.', [50, 62, 74]),
      find('Find every F', 'F is just left of each group of three. Press every F.', [53, 65, 77]),
      find('Up to the next C', 'Play the white keys from the C in the middle up to the next C, one after another.', [60, 62, 64, 65, 67, 69, 71, 72], { ordered: true }),
    ]),
    lesson('beat', 'The beat', 'Tap a steady pulse and hear high from low.', ['rhythm.pulse', 'ear.pulse', 'ear.high-low'], [
      read('A steady pulse', [
        'Music moves over a steady beat, like a ticking clock. It’s what you tap your foot to.',
        'The metronome clicks the beat. Tap along on one key: the C nearest the middle of your piano.',
      ]),
      tap('Tap the beat', 'Tap once with each click, and keep going if you slip.', 0),
      read('High and low', ['Keys to the right sound higher; keys to the left sound lower.', 'Hearing which way a tune moves is the start of playing by ear.']),
      ear('Higher or lower?', 'Listen to two notes and say whether the second is higher or lower.', 'high-low'),
    ]),
    lesson('fingers', 'Middle C and finger numbers', 'Find middle C and give each finger its number.', ['read.middle-c', 'tech.finger-numbers', 'tech.hand-shape'], [
      read('Middle C', ['The C nearest the middle of the piano is middle C. On a full-size piano it’s the fourth C from the left, usually below the maker’s name.', 'Most first pieces start there.'], {
        keys: [60],
      }),
      find('Press middle C', 'Find middle C and press it.', [60]),
      read('Finger numbers', [
        'Each finger has a number: thumb 1, index 2, middle 3, ring 4, little finger 5. Both hands use the same numbers.',
        'A small number by a note says which finger plays it.',
      ]),
      quiz('Which finger?', 'Which finger is number 4?', ['The index finger', 'The ring finger', 'The little finger'], 1, 'Count from the thumb: thumb 1, index 2, middle 3, ring 4, little finger 5.'),
      read(
        'Hand shape',
        [
          'Curve your fingers as if around a ball and play on their tips, with firm knuckles. The thumb rests on its side, on the corner of its tip.',
          'Keep your wrist level with the back of your hand. Film your hand from the side while it plays, and Keyfall checks its shape.',
        ],
        { look: 'right' },
      ),
      find('Five fingers on five keys', 'Put your right thumb on middle C and a finger on each white key up to G. Play C D E F G with fingers 1 2 3 4 5.', [60, 62, 64, 65, 67], {
        ordered: true,
      }),
    ]),
  ]),
  unit('rhythm', 'First rhythms', 1, [
    lesson('quarter-notes', 'Quarter notes and bars', 'Notes that last, four beats to a bar.', ['rhythm.note-values', 'rhythm.four-four', 'tech.five-finger'], [
      read('Notes that last', [
        'A quarter note lasts one beat, a half note two and a whole note four.',
        'Their shapes tell them apart: a whole note is an open oval, a half note an open oval with a stem, and a quarter note is filled in.',
      ]),
      read('Bars of four', [
        'Bar lines split music into bars. In 4/4 time each bar holds four beats, and the first beat of each bar is the strongest.',
        'Count 1 2 3 4, 1 2 3 4 as you play, a little louder on 1.',
      ]),
      wait('Up and down', 'Play each note as it lights up. The music waits for you.', FIVE),
      inTime('Up and down in time', 'Now the music keeps going. Play each note as it reaches the keys, one finger per key.', FIVE, { tempo: 0.8 }),
    ]),
    lesson('long-notes', 'Half notes and counting', 'Hold long notes for their full length.', ['rhythm.counting', 'practice.slow-first'], [
      read('Count aloud', [
        'A half note lasts two beats. Count every beat aloud as you play, the beats of long notes too: 1 2 3 4.',
        'Counting aloud keeps long notes long. Your teacher will listen for it.',
      ]),
      read('Slow and right first', [
        'Learn a new piece slowly enough to play it right. Speed comes later, and comes more easily from a slow, right start.',
        'This piece starts slowly before it goes up to speed.',
      ]),
      wait('Long notes', 'Hold each half note for two counts.', LONG),
      inTime('Slowly in time', 'Slowly, in time, counting aloud.', LONG, { tempo: 0.6 }),
      inTime('Up to speed', 'Now nearly up to speed.', LONG, { tempo: 0.9 }),
    ]),
    lesson('rests', 'Rests', 'Count through the silences.', ['rhythm.rests', 'practice.daily'], [
      read('Rests', [
        'A rest is a beat of silence. It counts like a note: a quarter rest lasts one beat, a half rest two and a whole rest a whole bar.',
        'Keep counting through a rest and come back in on time.',
      ]),
      tap('Tap with rests', 'Tap the notes and stay silent through the rests.', 2),
      wait('Rest and go', 'Lift your hand on the rests.', RESTS),
      inTime('Rest and go in time', 'Keep counting through the rests.', RESTS, { tempo: 0.8 }),
      read('A little most days', [
        'Ten minutes most days beats an hour once a week: your hands learn between sessions.',
        'Each day’s plan fits the minutes you set in Options. A short plan every day beats a long one now and then.',
      ]),
    ]),
  ]),
  unit('reading', 'Reading music', 1, [
    lesson('treble', 'The treble staff', 'Read C to G for the right hand.', ['theory.staff', 'read.treble-c', 'read.steps-skips'], [
      read(
        'Lines and spaces',
        [
          'Music is written on a staff of five lines. Notes sit on the lines or in the spaces between them, and higher notes sit higher.',
          'The clef at the start names the notes. The treble clef, for the right hand, curls around the line of G.',
        ],
        { staff: { clef: 'treble', notes: ['C4', 'D4', 'E4', 'F4', 'G4'] } },
      ),
      read('C to G', 'Middle C sits on its own short line below the treble staff. D hangs below the bottom line, E sits on it, F is in the first space and G on the second line.', {
        staff: { clef: 'treble', notes: ['C4', 'D4', 'E4', 'F4', 'G4'] },
      }),
      quiz('Name the note', 'Which note is this?', ['C', 'E', 'G'], 1, 'E sits on the bottom line of the treble staff.', { clef: 'treble', notes: ['E4'] }),
      quiz('Name the note', 'And this one?', ['F', 'G', 'A'], 1, 'G is on the second line, the one the treble clef curls around.', { clef: 'treble', notes: ['G4'] }),
      read('Steps and skips', 'From a line to the next space, or a space to the next line, is a step: the next key. From a line to the next line, or a space to the next space, is a skip: one key missed.', {
        staff: { clef: 'treble', notes: ['C4', 'D4', 'E4', 'G4'] },
      }),
      quiz('Step or skip?', 'How does the second note move?', ['A step up', 'A skip up'], 1, 'E and G are both on lines, so G is a skip up from E.', { clef: 'treble', notes: ['E4', 'G4'] }),
      wait('Steps and skips', 'Read the notes as steps and skips.', STEPS),
      inTime('Steps and skips in time', 'Look at the staff rather than your hands.', STEPS, { tempo: 0.8 }),
    ]),
    lesson('bass', 'The bass staff', 'The left hand’s notes and the grand staff.', ['read.bass-c', 'read.grand-staff'], [
      read(
        'The bass clef',
        [
          'The left hand reads the bass staff. Its clef’s two dots sit either side of the line of F.',
          'The C an octave below middle C sits in the second space. Put your left little finger on it: C D E F G go up from there to the thumb.',
        ],
        { staff: { clef: 'bass', notes: ['C3', 'D3', 'E3', 'F3', 'G3'] } },
      ),
      quiz('Name the note', 'Which note is this?', ['A', 'C', 'E'], 1, 'C is in the second space of the bass staff, an octave below middle C.', { clef: 'bass', notes: ['C3'] }),
      wait('Left hand', 'Your left hand, from C with finger 5.', ex('lh-c', 'Left hand', { lh: 'C3q@5 D3@4 E3@3 F3@2 | G3w@1 | G3q@1 F3@2 E3@3 D3@4 | C3w@5' })),
      read('The grand staff', ['The two staves joined by a brace make the grand staff: treble for the right hand, bass for the left.', 'Middle C sits between them, on a short line of its own.']),
      wait('Taking turns', 'The right hand plays, then the left.', TURNS),
      inTime('Taking turns in time', 'Get the left hand ready during the right hand’s long note.', TURNS, { tempo: 0.8 }),
    ]),
    lesson('from-staff', 'Reading from the staff', 'No falling notes: just the music.', ['read.from-staff', 'tech.free-arm'], [
      read('The music alone', [
        'So far the falling notes and lit keys have shown you where to go. Now read the notes from the staff yourself.',
        'Look ahead along the staff, not down at your hands, and feel for the next key by its step or skip.',
      ]),
      read(
        'A free arm',
        [
          'Let your shoulders drop and your arms hang loose. Each finger drops into the key with the weight of the arm behind it, and the wrist stays soft.',
          'If your shoulders creep up, stop, shake your arms out and start again. Film yourself from the side to see whether they do.',
        ],
        { look: 'body' },
      ),
      wait('With the lights', 'The keys still light up, but nothing falls.', song('mary-had-a-little-lamb'), LIGHTS),
      inTime('From the staff alone', 'Only the sheet now.', song('mary-had-a-little-lamb'), { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('lightly-row', 'Lightly Row', 'A longer piece from the sheet.', [], [
      read('Lightly Row', 'A folk song in C position. Find the long notes first, then read the steps and skips between them.'),
      wait('Learn the notes', 'At your own pace.', song('lightly-row'), LIGHTS),
      inTime('Play it through', 'From the sheet, in time.', song('lightly-row'), { ...SHEET, tempo: 0.8 }),
    ], ['read.from-staff', 'read.steps-skips']),
  ]),
  unit('positions', 'Reading further', 2, [
    lesson('landmarks', 'Landmark notes', 'Read from a few notes you know at a glance.', ['read.landmarks', 'read.intervals', 'ear.step-skip'], [
      read(
        'Landmarks',
        [
          'A few notes are worth knowing at a glance: treble G on the second line, bass F between the clef’s dots, middle C between the staves, and the Cs an octave either side: treble C in the third space and bass C in the second.',
          'Read other notes as steps and skips from the nearest landmark.',
        ],
        { staff: { clef: 'treble', notes: ['G4', 'C5'] } },
      ),
      quiz('Name the note', 'Which note is this?', ['A', 'C', 'E'], 1, 'Treble C sits in the third space, an octave above middle C.', { clef: 'treble', notes: ['C5'] }),
      quiz('Name the note', 'And this one?', ['F', 'A', 'D'], 0, 'Bass F sits on the fourth line, between the bass clef’s two dots.', { clef: 'bass', notes: ['F3'] }),
      read(
        'Intervals',
        'The distance between two notes is an interval. A step is a 2nd and a skip a 3rd. A 4th goes from a line to a space or a space to a line; a 5th from a line to the line after next, or a space to the space after next.',
        { staff: { clef: 'treble', notes: ['C4', 'D4', 'C4', 'E4', 'C4', 'F4', 'C4', 'G4'] } },
      ),
      quiz('What interval?', 'How far apart are these notes?', ['A 3rd', 'A 4th', 'A 5th'], 2, 'C to G spans five letters, C D E F G: a 5th.', { clef: 'treble', notes: [['C4', 'G4']] }),
      ear('Step or skip?', 'Does the tune move by a step or a skip?', 'step-skip'),
      wait('Two at once', 'Some notes are played together: press both keys at the same moment.', FIFTHS, LIGHTS),
      inTime('Two at once in time', 'From the sheet.', FIFTHS, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('eighths', 'Eighth notes', 'Two notes to a beat.', ['rhythm.eighths', 'sight.rhythm'], [
      read('Two to a beat', ['An eighth note lasts half a beat, so two fill one beat. Joined by a beam, they come in pairs or fours.', 'Count them 1 and 2 and 3 and 4 and.']),
      tap('Tap eighths', 'Tap the rhythm with the clicks.', 3),
      tap('Rhythms at sight', 'A new rhythm each time. Read it during the count-in and keep going.', 4),
      wait('Hot Cross Buns', 'The eighths are twice as quick as the quarters.', song('hot-cross-buns'), LIGHTS),
      inTime('Hot Cross Buns in time', 'Count 1 and 2 and.', song('hot-cross-buns'), { ...SHEET, tempo: 0.9 }),
    ]),
    lesson('three-four', 'Three and two beats in a bar', 'Waltzes, marches and the dotted half note.', ['rhythm.three-four', 'rhythm.dotted-half', 'rhythm.two-four', 'theory.time-signatures'], [
      read('Time signatures', [
        'The two numbers at the start are the time signature. The top one says how many beats fill a bar, and the 4 below says each beat is a quarter note.',
        '3/4 has three beats in a bar, counted 1 2 3, like a waltz. 2/4 has two, like a march.',
      ]),
      quiz('Beats in a bar', 'In 3/4 time, how many quarter notes fill a bar?', ['Two', 'Three', 'Four'], 1, 'The top number counts the beats in a bar: three.'),
      wait('Waltz', 'Count 1 2 3, with the weight on 1.', ex('waltz', 'Waltz', { time: [3, 4], rh: 'C4q@1 E4@3 G4@5 | G4h@5 E4q@3 | F4q@4 E4@3 D4@2 | C4h@1 rq' }), LIGHTS),
      read('The dotted half note', 'A dot adds half a note’s length again. A dotted half note lasts three beats: a whole bar of 3/4.'),
      wait('Long waltz notes', 'Hold each dotted half note for three counts.', ex('waltz-long', 'Long waltz notes', { time: [3, 4], rh: 'E4q@3 D4@2 C4@1 | G4h.@5 | F4q@4 E4@3 D4@2 | C4h.@1' }), LIGHTS),
      inTime('March', 'Two beats in a bar: left, right.', MARCH, SHEET),
    ]),
    lesson('hands-separately', 'One hand holds', 'Learn each hand alone, then together.', ['practice.hands-separately', 'tech.hold-under'], [
      read('Hands separately first', [
        'Learn each hand alone before you put them together, so each knows its part.',
        'Keyfall takes every new piece that way: you hear it, play the right hand, then the left, then both.',
      ]),
      wait('Right hand', 'The right hand’s part alone.', HOLD_MOVE, { ...LIGHTS, hands: 'R' }),
      wait('Left hand', 'The left hand’s part alone.', HOLD_MOVE, { ...LIGHTS, hands: 'L' }),
      read('One hand holds', 'Now both: the left hand holds a long note while the right hand moves over it. Keep the left key down for the whole bar.'),
      wait('Together', 'Both hands, at your own pace.', HOLD_MOVE, LIGHTS),
      inTime('Together in time', 'Both hands, in time.', HOLD_MOVE, { ...SHEET, tempo: 0.8 }),
    ]),
  ]),
  unit('touch', 'Touch and sound', 2, [
    lesson('legato-staccato', 'Smooth and detached', 'Legato, staccato and how they sound.', ['tech.legato', 'tech.staccato', 'expr.articulation', 'ear.loud-smooth'], [
      read('Legato', ['Legato means smooth: each key comes up just as the next goes down, so the notes join with no gap.', 'A curved line over notes, a slur, asks for legato.']),
      wait('Legato', 'Join every note to the next.', ex('legato', 'Legato', { rh: '(C4q@1 D4@2 E4@3 F4@4 | G4w@5) | (G4q@5 F4@4 E4@3 D4@2 | C4w@1)' }), LIGHTS),
      read('Staccato', 'Staccato means short and detached, and is written as a dot over or under the note. Let the key spring straight back up, as if it were hot.'),
      wait('Staccato', 'Short and bouncy.', ex('staccato', 'Staccato', { rh: "C4q@1' E4@3' G4@5' E4@3' | C4h@1 rh | D4q@2' F4@4' G4@5' F4@4' | E4h@3 C4@1" }), LIGHTS),
      ear('Smooth or detached?', 'Is the tune played smoothly or detached?', 'articulation'),
      inTime('Both touches', 'Smooth where there’s a slur, short where there are dots. Make the difference easy to hear.', TOUCHES, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('loud-soft', 'Forte and piano', 'Loud and soft from the speed of the key.', ['tech.touch', 'expr.f-p'], [
      read('Loud and soft', [
        'On a piano, loud and soft come from how fast the key goes down, not from pressing harder once it’s down.',
        'f, forte, means loud; p, piano, means soft.',
      ]),
      ear('Loud or quiet?', 'How loud is the tune, and does it change?', 'dynamics'),
      wait('Echoes', 'Loud, then soft like an echo.', ECHO, LIGHTS),
      inTime('Echoes in time', 'Make the echoes clearly softer.', ECHO, { ...SHEET, tempo: 0.9 }),
    ]),
    lesson('by-ear', 'Playing by ear', 'Hear a short tune and play it back.', ['ear.playback-3', 'ear.sing-back'], [
      read('Hear it, then play it', [
        'Playing back a tune you’ve just heard trains your ear and hands together. Sing it first, quietly or in your head: if you can sing it, you can find it.',
        'Each tune starts on the first or third note of the key, which you hear as a chord first.',
      ]),
      playback('Play it back', 'Listen, then play the tune back.', 0),
      read('Singing back', 'At lessons your teacher may play a short phrase for you to sing back. Practise by singing these tunes before you play them.'),
    ]),
    lesson('make-up', 'Make up a tune', 'Five keys, a steady beat and your own ideas.', ['create.improvise', 'create.answer'], [
      read('Making it up', [
        'With just five keys you can make up a tune: move by steps and skips, repeat a note, and give it a rhythm you like.',
        'Keep the beat going, play something in every bar and finish on the home note, C.',
      ]),
      improvise('Your tune', 'Make up a tune over four bars of chords.', 'C'),
      read('Question and answer', ['Tunes often come in pairs of phrases: a question that leaves you waiting, and an answer that comes home.', 'Keyfall plays a question; answer it with a phrase of your own that ends on C.']),
      improvise('Answer', 'Answer the question and end on C.', 'C', { answer: true }),
    ]),
  ]),
  unit('black-keys', 'Sharps, flats and positions', 2, [
    lesson('half-steps', 'Half steps and black keys', 'Sharps and flats on the keyboard.', ['theory.half-whole', 'theory.sharps-flats', 'tech.black-keys'], [
      read('Half and whole steps', 'A half step is from one key to the very next, black or white. A whole step is two half steps, with one key between.', { keys: [64, 65] }),
      find('A half step', 'Press E, then the key a half step above it.', [64, 65], { ordered: true }),
      read('Sharps and flats', [
        'A sharp ♯ raises a note a half step and a flat ♭ lowers it a half step. The black key between C and D is both C♯ and D♭.',
        'Reach into the keys for a black key and keep the hand in its shape.',
      ], { keys: [61, 63] }),
      find('F sharp', 'Press every F♯: the black key just right of F.', [54, 66, 78]),
      find('B flat', 'Press every B♭: the black key just left of B.', [58, 70, 82]),
      quiz('Two names', 'What is another name for G♯?', ['A♭', 'A♯', 'G♭'], 0, 'G♯ is a half step above G, and the same key is a half step below A: A♭.'),
    ]),
    lesson('first-sharp', 'Your first sharp', 'Accidentals and fingering.', ['read.accidentals', 'read.fingering'], [
      read('Accidentals', 'A sharp, flat or natural sign before a note is an accidental. It lasts to the end of the bar, and a natural ♮ cancels it.'),
      wait('D position', 'Thumb on D, and finger 3 on F♯.', D_POSITION, LIGHTS),
      read('Fingering', 'The small numbers by the notes are the fingering. Following it keeps your hand in position and saves awkward jumps. Your teacher will check that you use it.'),
      inTime('D position in time', 'From the sheet, with the written fingers.', D_POSITION, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('pentascales', 'Five-finger patterns', 'Major and minor pentascales.', ['theory.pentascale', 'tech.pentascales-a', 'ear.major-minor'], [
      read('Major pentascales', [
        'A five-finger pattern, or pentascale, is the first five notes of a scale: whole, whole, half and whole steps. From C: C D E F G.',
        'Start on G and the same steps give G A B C D. Start on D and you need F♯: D E F♯ G A.',
      ]),
      read('Minor pentascales', ['A minor pentascale lowers the third note a half step: whole, half, whole and whole steps. From A: A B C D E.', 'Major sounds bright and minor darker; listen to the third.']),
      ear('Major or minor?', 'Is the chord major or minor?', 'major-minor'),
      wait('C pentascale', 'Up and down, then the closing chord.', tech({ kind: 'pentascale', key: 'C', hands: 'R', value: 'q', bpm: 100 }), LIGHTS),
      inTime('G pentascale', 'The same pattern from G.', tech({ kind: 'pentascale', key: 'G', hands: 'R', value: 'q', bpm: 100 }, true), { ...SHEET, tempo: 0.8 }),
      inTime('D pentascale', 'From D, with F♯.', tech({ kind: 'pentascale', key: 'D', hands: 'R', value: 'q', bpm: 100 }, true), { ...SHEET, tempo: 0.8 }),
      inTime('A minor pentascale', 'From A, all white keys.', tech({ kind: 'pentascale', key: 'Am', hands: 'R', value: 'q', bpm: 100 }), { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('positions', 'New positions', 'Moving the hand, and middle C for the left hand.', ['tech.shifts', 'read.positions-a', 'read.ledger-c'], [
      read('Moving the hand', 'Pieces often move the hand to a new position. Move during a rest or a long note, lightly and early, with your eyes on the first note of the new position.'),
      wait('C and G positions', 'Move up to G during the rest, and back again later.', SHIFT, LIGHTS),
      read(
        'Middle C for the left hand',
        'The left hand also plays with its thumb on middle C. Written for the left hand, middle C sits on a short line above the bass staff, with B and D just beside it.',
        { staff: { clef: 'bass', notes: ['B3', 'C4', 'D4'] } },
      ),
      quiz('Name the note', 'Which note is this?', ['A', 'C', 'E'], 1, 'Middle C, on a short line above the bass staff.', { clef: 'bass', notes: ['C4'] }),
      wait('Left thumb on middle C', 'Left hand from middle C down to F.', ex('lh-middle-c', 'Left thumb on middle C', { lh: 'C4q@1 B3@2 A3@3 G3@4 | F3h@5 rh | F3q@5 G3@4 A3@3 B3@2 | C4w@1' }), LIGHTS),
      inTime('Positions in time', 'Move early, land on time.', SHIFT, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('triads', 'Triads', 'Three notes that make a chord.', ['theory.triads', 'tech.c-triad'], [
      read('Triads', 'Play the first, third and fifth notes of a pentascale together and you have a triad. C E G is the C major triad; a minor pentascale gives a minor triad, such as A C E.'),
      find('C major', 'Play C, E and G together.', [60, 64, 67], { chord: true }),
      find('A minor', 'Play A, C and E together.', [57, 60, 64], { chord: true }),
      read('Up an octave', 'Move the bottom note up an octave and the triad keeps its name: E G C and G C E are C major too. Play the triad up the keyboard this way, broken and then solid.'),
      wait('Broken C triads', 'One note at a time, up and down.', tech({ kind: 'broken-triads', key: 'C', hands: 'R', bpm: 60 }), LIGHTS),
      inTime('Solid C triads', 'All three notes together.', tech({ kind: 'solid-triads', key: 'C', hands: 'R', bpm: 72 }), { ...SHEET, tempo: 0.8 }),
    ]),
  ]),
  unit('practising', 'Practising and sight-reading', 2, [
    lesson('practice-loop', 'Fixing a hard spot', 'Take it out, get it right, then speed up.', ['practice.loop', 'practice.accurate-reps', 'practice.tempo-steps'], [
      read('Take out the hard bar', [
        'When one bar keeps going wrong, don’t start the whole piece again. Take that bar out and repeat it, slowly, until it’s right.',
        'After each run Keyfall names the bars where most slips were and offers to repeat them on their own.',
      ]),
      read('Right three times running', 'A hard bar is mended when it comes out right three times in a row, not once. Keyfall counts, slows down when it keeps going wrong, and takes you back to the piece once it’s right.'),
      read('Then speed up in steps', 'Once a passage is right, raise the tempo a little, five or ten per cent, and get it right again before the next step.'),
      inTime('Slowly', 'If a bar goes wrong, repeat it on its own.', TRICKY, { ...SHEET, tempo: 0.6 }),
      inTime('A step faster', 'A little faster.', TRICKY, { ...SHEET, tempo: 0.8 }),
      inTime('Up to speed', 'Full speed.', TRICKY, SHEET),
    ]),
    lesson('clap-back', 'Tapping back and sight-reading', 'Rhythms by ear, and keeping going at sight.', ['ear.clapback', 'sight.keep-going', 'sight.steps'], [
      read('Hear it, tap it back', 'Keyfall plays a two-bar rhythm twice. Tap it back on middle C, in time with the clicks.'),
      tap('Tap it back', 'Listen, then tap the rhythm back.', 3, true),
      read('Sight-reading', [
        'Sight-reading is playing music you’ve never seen. The rule is to keep going: keep the beat, and if a note goes wrong, leave it and play the next one.',
        'First look it through: the time signature, the first note and its finger, and where the tune goes up or down.',
      ]),
      sight('Two bars at sight', 'A new tune by step each time.', 0),
      sight('Four bars at sight', 'Keep going whatever happens.', 1),
    ]),
  ]),
  unit('together', 'Hands together', 3, [
    lesson('hands-together', 'Both hands moving', 'Two hands in different rhythms.', ['tech.hands-together', 'read.hands-together'], [
      read('Both hands moving', [
        'Now both hands move at once, in different rhythms. Learn each hand alone first, then put them together slowly.',
        'Read both staves at once: take the notes that start together as one picture.',
      ]),
      wait('Right hand', 'The right hand alone.', TOGETHER, { ...LIGHTS, hands: 'R' }),
      wait('Left hand', 'The left hand alone.', TOGETHER, { ...LIGHTS, hands: 'L' }),
      wait('Together, slowly', 'Both hands at your own pace.', TOGETHER, { ...LIGHTS, tempo: 0.6 }),
      inTime('Together in time', 'From the sheet, both hands.', TOGETHER, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('turns-between', 'A tune shared by the hands', 'Follow the tune from one staff to the other.', ['read.hands-split', 'read.positions-b', 'sight.prep-b'], [
      read('Passing the tune', 'Some tunes pass from one hand to the other. Follow the tune across the staves: when it drops below middle C, the left hand takes over.'),
      wait('Shared tune', 'The tune goes right hand, left hand, right hand.', ex('shared', 'Shared tune', { rh: 'C4q@1 D4@2 E4@3 F4@4 | G4h@5 E4@3 | rw | rh C4h@1', lh: 'rw | rw | G3q@1 F3@2 E3@3 D3@4 | C3h@5 rh' }), LIGHTS),
      read('G position', 'In G position the right thumb plays the G above middle C and the left little finger the G on the bottom line of the bass staff. Both hands play G A B C D.'),
      inTime('G position', 'The left hand holds while the right plays.', G_POSITION, { ...SHEET, tempo: 0.8 }),
      sight('Hands take turns at sight', 'The tune passes between the hands.', 2),
    ]),
    lesson('phrases', 'Slurs and phrases', 'Phrases, terms and the Initial grade test.', ['expr.slurs', 'theory.terms', 'sight.initial'], [
      read('Phrases', 'A slur over a group of notes is a phrase, like a sentence in speech. Join the notes under it, then lift the hand at its end so the next phrase starts fresh.'),
      wait('Phrases', 'Lift at the end of each slur.', PHRASES, LIGHTS),
      read('Terms and signs', [
        'Music uses Italian words and signs: f forte, loud; p piano, soft; legato, smooth; staccato, detached.',
        'For speed: allegro is quick and lively, moderato moderate, andante at a walking pace.',
      ]),
      quiz('Terms', 'What does andante mean?', ['Quick and lively', 'At a walking pace', 'Very slowly'], 1, 'Andante comes from the Italian for walking.'),
      quiz('Signs', 'What does a dot over a note ask for?', ['Staccato: short and detached', 'An accent', 'Legato'], 0, 'A dot above or below a note means staccato.'),
      inTime('Phrases in time', 'From the sheet.', PHRASES, { ...SHEET, tempo: 0.9 }),
      sight('Initial grade sight-reading', 'Four bars in one hand, as in the ABRSM Initial test.', 1),
    ]),
  ]),
  unit('scales', 'Scales and keys', 3, [
    lesson('major-scale', 'The major scale and key signatures', 'Whole and half steps, and playing in G.', ['theory.major-scale', 'theory.key-signatures', 'read.key-signatures'], [
      read('Whole and half steps', [
        'A major scale has eight notes from a letter up to the next of the same name, in the pattern whole, whole, half, whole, whole, whole, half.',
        'From C every step falls on white keys. From G the seventh note has to be F♯ to keep the pattern.',
      ], { keys: [67, 69, 71, 72, 74, 76, 78, 79] }),
      quiz('G major', 'Which note of the G major scale is sharp?', ['C', 'F', 'B'], 1, 'G A B C D E F♯ G: the F is raised to keep the half step at the top.'),
      read('Key signatures', [
        'Instead of writing F♯ each time, a piece in G major puts one sharp, on the F line, at the start of each staff: the key signature. Every F is then played as F♯.',
        'F major has one flat, B♭. C major has none.',
      ], { staff: { clef: 'treble', notes: ['G4'], keyFifths: 1 } }),
      quiz('Key signatures', 'With this key signature, which key plays the note on the top line?', ['F', 'F♯', 'E'], 1, 'The sharp on the F line makes every F an F♯.', { clef: 'treble', notes: ['F5'], keyFifths: 1 }),
      wait('In G major', 'Every F is F♯, though no sharp is written by the note.', IN_G, LIGHTS),
      inTime('In G major in time', 'From the sheet.', IN_G, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('thumb-under', 'Thumb under and the scale', 'More than five notes in a row.', ['tech.thumb-under', 'theory.minor-scale', 'tech.scales-1oct'], [
      read('Thumb under', [
        'To play more than five notes in a row, pass the thumb under the hand: after finger 3 the thumb slides under to the next key, and the hand follows.',
        'Keep the wrist level and the sound even, with no bump as the thumb arrives.',
      ]),
      wait('Thumb under', 'The thumb goes under after E, and finger 3 crosses back over on the way down.', ex('thumb', 'Thumb under', { rh: 'C4q@1 D4@2 E4@3 F4@1 | G4w@2 | G4q@2 F4@1 E4@3 D4@2 | C4w@1' }), LIGHTS),
      read('Minor scales', [
        'A natural minor scale uses the notes of the major scale with the same key signature, starting on its sixth note: A minor runs from A to A on the white keys.',
        'D minor has B♭ and E minor F♯.',
      ]),
      wait('C major scale', 'One octave up and down, in even eighths.', tech({ kind: 'scale', key: 'C', hands: 'R', octaves: 1, value: 'e', bpm: 60 }), LIGHTS),
      inTime('C major scale in time', 'Listen for an even sound as the thumb passes.', tech({ kind: 'scale', key: 'C', hands: 'R', octaves: 1, value: 'e', bpm: 60 }), SHEET),
      inTime('G major scale', 'With F♯ from the key signature.', tech({ kind: 'scale', key: 'G', hands: 'R', octaves: 1, value: 'e', bpm: 60 }), SHEET),
    ]),
    lesson('contrary', 'Contrary motion and pentascales in eighths', 'Mirror images and quicker patterns.', ['tech.contrary-1oct', 'tech.pentascales-b'], [
      read('Mirror images', 'In contrary motion the hands start on the same note an octave apart and move away from each other and back, like a mirror. Both thumbs start on C.'),
      wait('Over a fifth', 'Out to G and back.', tech({ kind: 'contrary', key: 'C', hands: 'both', octaves: 0, value: 'e', bpm: 60 }), LIGHTS),
      inTime('Over an octave', 'Both thumbs pass under at the same time.', tech({ kind: 'contrary', key: 'C', hands: 'both', octaves: 1, value: 'e', bpm: 60 }), SHEET),
      inTime('D major pentascale in eighths', 'Two notes to each beat.', tech({ kind: 'pentascale', key: 'D', hands: 'R', value: 'e', bpm: 60 }), SHEET),
      inTime('D minor pentascale in eighths', 'With B♭ in the key signature.', tech({ kind: 'pentascale', key: 'Dm', hands: 'R', value: 'e', bpm: 60 }), SHEET),
    ]),
    lesson('inversions', 'Inversions and chords I and V', 'Turning triads around, and two chords to harmonise with.', ['theory.inversions', 'tech.broken-triads', 'theory.primary-chords', 'create.harmonise'], [
      read('Inversions', 'A triad with its root at the bottom is in root position. Move the root to the top and it’s in first inversion, with the third at the bottom; move the third up too and it’s in second inversion, with the fifth at the bottom.'),
      quiz('Which inversion?', 'Which position is this C major triad in?', ['Root position', 'First inversion', 'Second inversion'], 1, 'E is at the bottom: the third of C major, so first inversion.', {
        clef: 'treble',
        notes: [['E4', 'G4', 'C5']],
      }),
      wait('Broken triads', 'C major through its inversions, in threes.', tech({ kind: 'broken-triads', key: 'C', hands: 'R', bpm: 150 }), LIGHTS),
      inTime('C major arpeggio over a fifth', 'C E G up and down.', tech({ kind: 'arpeggio', key: 'C', hands: 'R', octaves: 0, bpm: 58 }), LIGHTS),
      read('Chords I and V', [
        'Number the notes of a scale 1 to 7 and build a triad on each. The triad on 1 is chord I, home. The triad on 5 is chord V, which wants to go home.',
        'In C major, I is C E G and V is G B D. Under a tune, choose the one that shares its notes.',
      ]),
      find('Chord V', 'Play G, B and D together below middle C.', [55, 59, 62], { chord: true }),
      quiz('Which chord fits?', 'A bar of the tune has G and D in it. Which chord fits under it in C major?', ['I: C E G', 'V: G B D'], 1, 'G and D are both notes of chord V.'),
      inTime('I and V under a tune', 'The left hand plays chords I and V; B D G is chord V with G on top.', I_V, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('ties-pickups', 'Ties and upbeats', 'Notes held across the beat, and pieces that start early.', ['rhythm.ties', 'rhythm.pickup', 'ear.metre'], [
      read('Ties', 'A tie is a curve joining two notes of the same pitch. Play the first and hold it through the second without playing it again.'),
      wait('Ties', 'Hold the tied notes across the bar line.', ex('ties', 'Ties', { rh: 'C4h@1 E4@3~ | E4h@3 G4@5 | F4q@4 E4@3 D4h@2~ | D4h@2 C4@1' }), LIGHTS),
      read('Upbeats', 'Some pieces start before the first full bar, on an upbeat. Count the missing beats first: in 3/4 with one upbeat, count 1 2 and play on 3.'),
      ear('Two or three?', 'Is the music in two time or three time?', 'metre'),
      inTime('Upbeat waltz', 'Count 1 2, and come in on 3.', UPBEAT, { ...SHEET, tempo: 0.9 }),
    ]),
  ]),
  unit('expression', 'Expression', 3, [
    lesson('mezzo', 'Four levels and accents', 'mp, mf and notes that stand out.', ['expr.mf-mp', 'expr.accents', 'ear.changes'], [
      read('Between loud and soft', 'mf, mezzo forte, is moderately loud and mp, mezzo piano, moderately soft. With p and f that makes four levels: p, mp, mf and f.'),
      wait('Four levels', 'Each bar a little louder.', LEVELS, LIGHTS),
      read('Accents', 'An accent > asks for one note louder than those around it. Give it a quicker key stroke, then go straight back to the level before.'),
      wait('Accents', 'Only the marked notes stand out.', ex('accents', 'Accents', { rh: '!mf C4q@1> D4@2 E4@3 F4@4 | G4q@5> F4@4 E4@3 D4@2 | C4q@1> E4@3 G4@5> E4@3 | C4w@1' }), LIGHTS),
      ear('Getting louder or quieter?', 'Does the tune stay loud or quiet, or change gradually?', 'dynamics'),
      inTime('Four levels in time', 'Four clear levels.', LEVELS, SHEET),
    ]),
    lesson('hairpins', 'Crescendo, diminuendo and balance', 'Growing, fading, and a tune over chords.', ['expr.hairpins', 'tech.balance'], [
      read('Hairpins', 'A crescendo, an opening wedge, grows louder little by little. A diminuendo, a closing wedge, grows softer.'),
      wait('Growing and fading', 'Grow to forte, then fade back to piano.', HAIRPINS, LIGHTS),
      read('Tune over chords', [
        'When one hand has the tune and the other accompanies, play the tune a little louder, so it sings over the chords.',
        'Keyfall hears both hands as one sound, so ask your teacher whether the tune comes through.',
      ]),
      inTime('Tune and chords', 'Right hand mezzo forte, left hand piano.', BALANCE, { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('listen-back', 'Listening back', 'Hear yourself as a listener would.', ['practice.listen-back', 'practice.goal'], [
      read('Record and listen', [
        'Keyfall records what you play for real. Listen as if someone else were playing: is the beat steady, are the long notes long, do the louds and softs come through?',
        'Then choose one thing to change, and play it again with only that in mind. Your recordings are kept under Progress.',
      ]),
      forReal('Record a run', 'Play it through once, then listen back to it.', song('twinkle')),
      read('An aim for each practice', 'Start each practice with one clear aim, such as “bars 5 to 8 hands together at 80%”, and check at the end whether you got there.'),
    ]),
    lesson('ear-minor', 'Hearing more', 'Minor tunes by ear, changes, and a tune you know.', ['ear.playback-minor', 'ear.pitch-change', 'create.by-ear', 'sight.preview'], [
      playback('Play it back', 'The tunes may be in A minor now: the chord tells you the key.', 1),
      ear('What changed?', 'The phrase plays twice. What changed the second time?', 'change'),
      find('Mary by ear', 'You know Mary Had a Little Lamb. Starting on E, play its first phrase by ear.', [64, 62, 60, 62, 64, 64, 64], { ordered: true }),
      read('Look before you play', 'Before sight-reading, spend half a minute looking: the key and time signatures, the first note and finger, the rhythms and any hard spot. Keyfall gives you that time before each piece.'),
      sight('Sight-reading', 'Use the look-through.', 2),
    ]),
  ]),
  unit('grade-reading', 'Rhythm and reading for Grade 1', 4, [
    lesson('dotted-quarter', 'Dotted quarter notes', 'Long, short: a beat and a half, then a half.', ['rhythm.dotted-quarter', 'ear.clapback-dotted'], [
      read('Dotted quarter and eighth', [
        'A dotted quarter note lasts a beat and a half, so an eighth note fills the rest of the second beat: long, short. Count 1 2 and.',
        'It’s the same as a quarter note tied to an eighth.',
      ]),
      tap('Tap dotted rhythms', 'Read and tap.', 6),
      tap('Tap them back', 'Listen, then tap the rhythm back.', 6, true),
      wait('Ode to Joy', 'Long, short at the end of the line.', song('ode-to-joy-theme'), LIGHTS),
      inTime('Ode to Joy in time', 'From the sheet.', song('ode-to-joy-theme'), SHEET),
    ]),
    lesson('six-eight', '6/8 time', 'Two beats of three.', ['rhythm.six-eight'], [
      read('6/8', 'In 6/8 there are six eighth notes in a bar, felt as two beats of three: 1 2 3 4 5 6, with the weight on 1 and 4. A dotted quarter note fills one beat.'),
      wait('Row, Row, Row Your Boat', 'The right hand alone.', song('row-your-boat'), { ...LIGHTS, hands: 'R' }),
      inTime('Row, Row, Row Your Boat in time', 'Both hands, two beats to a bar.', song('row-your-boat'), { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('ledger-lines', 'Ledger lines and any position', 'Notes above and below the staves.', ['read.wide-range', 'read.any-position'], [
      read('Above and below', 'Notes above or below the staff sit on short ledger lines. Count up from the top line or down from the bottom: A above the treble staff is on the first ledger line, C on the second.'),
      quiz('Name the note', 'Which note is this?', ['G', 'A', 'B'], 1, 'One ledger line above the treble staff: A.', { clef: 'treble', notes: ['A5'] }),
      quiz('Name the note', 'And this one?', ['E', 'C', 'G'], 0, 'One ledger line below the bass staff: E.', { clef: 'bass', notes: ['E2'] }),
      read('Any position', 'A five-finger position can start on any key. Find the first note, set the hand over the next four keys, and read the rest as steps and skips.'),
      wait('Au clair de la lune', 'The right hand alone.', song('au-clair-de-la-lune'), { ...LIGHTS, hands: 'R' }),
      inTime('Au clair de la lune in time', 'Both hands.', song('au-clair-de-la-lune'), { ...SHEET, tempo: 0.8 }),
    ]),
  ]),
  unit('grade-technique', 'Technique for Grade 1', 4, [
    lesson('minor-keys', 'Relative and harmonic minors', 'Minor keys and two-octave scales.', ['theory.harmonic-minor', 'theory.relative-minor', 'tech.scales-2oct'], [
      read('Relative minors', 'Every major key shares its key signature with a minor key, its relative minor, which starts on its sixth note: C major and A minor, G major and E minor, F major and D minor.'),
      quiz('Relative minor', 'Which minor key shares G major’s key signature?', ['A minor', 'E minor', 'D minor'], 1, 'E is the sixth note of G major, so E minor has one sharp too.'),
      read('The harmonic minor', 'Raise the seventh note of a natural minor scale a half step and you have the harmonic minor: in A minor, G becomes G♯.'),
      wait('C major, two octaves', 'The thumb passes under twice each way.', tech({ kind: 'scale', key: 'C', hands: 'R', octaves: 2, value: 'e', bpm: 69 }), LIGHTS),
      inTime('A harmonic minor, left hand', 'With G♯ going up and down.', tech({ kind: 'scale', key: 'Am', hands: 'L', octaves: 2, harmonic: true, value: 'e', bpm: 69 }), SHEET),
      inTime('G major, two octaves', 'With F♯.', tech({ kind: 'scale', key: 'G', hands: 'R', octaves: 2, value: 'e', bpm: 69 }), SHEET),
    ]),
    lesson('arpeggios', 'Arpeggios, triads and the chromatic scale', 'The rest of the Grade 1 technique.', ['tech.arpeggios', 'tech.triads-l1', 'tech.chromatic'], [
      read('Arpeggios', 'An arpeggio plays a triad’s notes one after another up the keyboard, with the thumb passing under to the next octave.'),
      wait('G major arpeggio', 'G B D G and back.', tech({ kind: 'arpeggio', key: 'G', hands: 'R', octaves: 1, bpm: 58 }), LIGHTS),
      read('The chromatic scale', 'The chromatic scale moves by half steps, every key in turn: the thumb on the white keys, finger 3 on the black keys, and finger 2 where two white keys meet, at E–F and B–C.'),
      inTime('Chromatic scale', 'Every key from C to C and back.', tech({ kind: 'chromatic', key: 'C', hands: 'R', value: 'e', bpm: 69 }), SHEET),
      inTime('F major triads', 'Broken, through the inversions.', tech({ kind: 'broken-triads', key: 'F', hands: 'R', bpm: 150 }), SHEET),
    ]),
    lesson('together-scales', 'Scales hands together', 'Two thumbs passing at different times.', ['tech.scale-hands-together', 'tech.contrary-2oct'], [
      read('Hands together', 'Play C major with both hands an octave apart. The thumbs pass under at different times: the right after E, the left after G on the way up. Go slowly and listen for even eighths.'),
      wait('C major hands together', 'Slowly, both hands.', tech({ kind: 'scale', key: 'C', hands: 'both', octaves: 1, value: 'e', bpm: 60 }), { ...LIGHTS, tempo: 0.6 }),
      inTime('Contrary motion over two octaves', 'Out and back, both thumbs together.', tech({ kind: 'contrary', key: 'C', hands: 'both', octaves: 2, value: 'e', bpm: 69 }), { ...SHEET, tempo: 0.8 }),
    ]),
    lesson('pedal', 'The sustain pedal', 'Join chords without blurring them.', ['tech.pedal'], [
      read('Changing the pedal', [
        'The right pedal keeps notes sounding after the keys come up. Change it just after each new chord: play the chord, lift the pedal and press it straight back down, so the sounds join without blurring.',
        'Listen for the change: if two chords run into each other, bring the pedal all the way up before you press it again.',
        'Keyfall doesn’t check the pedal. Play it for your teacher.',
      ]),
      inTime('Canon in C', 'Change the pedal on the first beat of each bar, just after the left hand plays.', song('canon-in-c'), { ...SHEET, tempo: 0.8 }),
    ]),
  ]),
  unit('grade', 'Grade 1 musicianship', 4, [
    lesson('thirds', 'Thirds and longer tunes by ear', 'The ear tests of Grade 1 and Level 1.', ['ear.thirds', 'ear.playback-5', 'ear.sing-phrases'], [
      read('Major and minor thirds', 'A major third spans four half steps, as from C to E, and a minor third three, as from C to E♭. The major third sounds bright and the minor darker.'),
      ear('Major or minor third?', 'Name the third.', 'thirds'),
      playback('Five-note tunes', 'Longer tunes from the first five notes of the key.', 2),
      read('Sing it back', 'The exams ask you to sing back short phrases. Sing each tune here before you play it back, then check it on the keys.'),
    ]),
    lesson('phrasing', 'Shaping a phrase', 'Shape and character in a real piece.', ['expr.phrase', 'expr.character'], [
      read('Shape', 'A phrase grows towards its high point and falls away at its end, like a spoken sentence. Shape it like that even where no hairpins are written.'),
      read('Character', 'Every piece has a character: a minuet dances lightly, a lullaby sings smoothly. Decide the character before you play, and let it set your touch and tempo.'),
      wait('Minuet in G', 'The right hand alone.', song('minuet-in-g'), { ...LIGHTS, hands: 'R' }),
      inTime('Minuet in G in time', 'Both hands, lightly, like a dance.', song('minuet-in-g'), { ...SHEET, tempo: 0.7 }),
    ]),
    lesson('sight-grade', 'Sight-reading for the exams', 'The Grade 1 and Level 1 tests.', ['sight.grade-1', 'sight.level-1'], [
      read('In the exam', 'The examiner gives you half a minute to look before you play. Find the key and the time, set your hands on the first notes, and keep going whatever happens.'),
      sight('Grade 1 sight-reading', 'Four bars between the hands.', 3),
      sight('Once more', 'A new piece.', 3),
    ]),
    lesson('compose', 'A piece of your own', 'Eight bars of question and answer.', ['create.compose'], [
      improvise('Warm up', 'Answer a question in G major and end on G.', 'G', { answer: true }),
      read('Your own piece', [
        'Make up an eight-bar piece: a four-bar question that ends on chord V and a four-bar answer that comes home to chord I, with I and V in the left hand.',
        'Play it the same way twice, then play it for your teacher.',
      ]),
    ], ['create.answer', 'create.harmonise']),
    lesson('practice-plan', 'Practising like a musician', 'Mix it up, keep pieces going and play for others.', ['practice.interleave', 'practice.review', 'practice.perform'], [
      read('Mix it up', 'Practise several pieces and sections in one session rather than one thing the whole time. Switching feels harder, but more of it sticks.'),
      read('Keep pieces up', 'Play finished pieces again days and weeks later, so they stay in your hands.'),
      read('Play it for someone', 'Once a piece is ready, play it through for a listener without stopping, as in an exam. Slips will happen: keep going.'),
      forReal('Jingle Bells, for a listener', 'Ask someone to listen, and play it through without stopping.', song('jingle-bells')),
    ]),
  ]),
];

export const LESSONS: Lesson[] = UNITS.flatMap((u) => u.lessons);

export function lessonById(id: string): { lesson: Lesson; unit: Unit; index: number } | undefined {
  for (const unit of UNITS) {
    const lesson = unit.lessons.find((l) => l.id === id);
    if (lesson) return { lesson, unit, index: LESSONS.indexOf(lesson) };
  }
  return undefined;
}

let exercises: Map<string, SongDef> | null = null;

/** A piece or exercise that a lesson plays, by its id. */
export function exerciseById(id: string): SongDef | undefined {
  exercises ??= new Map(LESSONS.flatMap((l) => l.steps.flatMap((s) => (s.kind === 'play' ? [[s.song.id, s.song] as const] : []))));
  return exercises.get(id);
}

/** The unit a lesson belongs to. */
export function unitOf(lessonId: string): Unit | undefined {
  return UNITS.find((u) => u.lessons.some((l) => l.id === lessonId));
}
