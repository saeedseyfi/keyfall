// The skills map: what a player learns on the way to ABRSM Grade 1 and RCM Level 1,
// in four stages. The course says which skills each lesson teaches and the curriculum
// checks hold it to this map.

export type Strand = 'technique' | 'reading' | 'rhythm' | 'expression' | 'ear' | 'theory' | 'sight' | 'creative' | 'practice';

export type Stage = 1 | 2 | 3 | 4;

/**
 * Who can tell that a player has the skill: the app from the notes and their timing, the app
 * from how hard the keys go down and when they come up (exact from MIDI, by ear from a
 * recording), or a teacher.
 */
export type Judge = 'app' | 'midi' | 'teacher';

export interface Skill {
  id: string;
  strand: Strand;
  stage: Stage;
  title: string;
  /** What the player does to show the skill. */
  test: string;
  judge: Judge;
  /** Skills to learn first. */
  needs: string[];
  /** Keys of SOURCES: the exams that ask for the skill and the research behind teaching it. */
  refs: string[];
}

export const STRANDS: Record<Strand, string> = {
  technique: 'Technique',
  reading: 'Reading',
  rhythm: 'Rhythm',
  expression: 'Expression',
  ear: 'Ear',
  theory: 'Theory',
  sight: 'Sight-reading',
  creative: 'Making music up',
  practice: 'Practising',
};

export const STAGES: Record<Stage, { title: string; exams: string }> = {
  1: { title: 'First steps', exams: '' },
  2: { title: 'Stage 2', exams: 'RCM Preparatory A' },
  3: { title: 'Stage 3', exams: 'RCM Preparatory B, ABRSM Initial' },
  4: { title: 'Stage 4', exams: 'RCM Level 1, ABRSM Grade 1' },
};

const ABRSM = 'https://caswells-strings.co.uk/wp-content/uploads/2025/07/ABRSM-Piano-syllabus-2025-2026.pdf';
const RCM = 'https://teacherportal.rcmusic.com/getattachment/57f3734d-97e5-4777-b67e-4b1111ee31a3/piano-syllabus-2022-edition.pdf';

export const SOURCES: Record<string, { title: string; url: string }> = {
  'abrsm-initial': { title: 'ABRSM Piano Initial Grade, 2025 & 2026 syllabus', url: ABRSM },
  'abrsm-1': { title: 'ABRSM Piano Grade 1, 2025 & 2026 syllabus', url: ABRSM },
  'rcm-prep-a': { title: 'RCM Piano Preparatory A, 2022 syllabus', url: RCM },
  'rcm-prep-b': { title: 'RCM Piano Preparatory B, 2022 syllabus', url: RCM },
  'rcm-1': { title: 'RCM Piano Level 1, 2022 syllabus', url: RCM },
  'bragge-2006': { title: 'Bragge, Bialocerkowski & McMeeken 2006: pain and injury in pianists', url: 'https://doi.org/10.1093/occmed/kqi177' },
  'duke-2009': { title: 'Duke, Simmons & Cash 2009: accurate practice predicts retention', url: 'https://doi.org/10.1177/0022429408328851' },
  'mcpherson-renwick-2001': { title: 'McPherson & Renwick 2001: beginners practising alone ignore their errors', url: 'https://doi.org/10.1080/14613800120089232' },
  'miksza-2007': { title: 'Miksza 2007: practice strategies and achievement', url: 'https://doi.org/10.1177/0022429408317513' },
  'barry-1992': { title: 'Barry 1992: structured practice', url: 'https://doi.org/10.1177/0305735692202002' },
  'hallam-2012': { title: 'Hallam et al. 2012: practising strategies across grades', url: 'https://doi.org/10.1177/0305735612443868' },
  'lappe-2018': { title: 'Lappe, Lappe & Keller 2018: timing and note order are learnt separately', url: 'https://pubmed.ncbi.nlm.nih.gov/30485336/' },
  'wilson-pfeiffer-2023': { title: 'Wilson & Pfeiffer 2023: learners ignore notation beside falling notes', url: 'https://www.frontiersin.org/articles/10.3389/frvir.2023.1207397/full' },
  'zhang-liu-2026': { title: 'Zhang & Liu 2026: gains with feedback switched on may not last without it', url: 'https://doi.org/10.3389/fpsyg.2026.1956107' },
  'mcpherson-1997': { title: 'McPherson, Bailey & Sinclair 1997: sight-reading, playing by ear and improvising', url: 'https://doi.org/10.2307/3345469' },
  'kopiez-lee-2008': { title: 'Kopiez & Lee 2008: reading experience predicts sight-reading', url: 'https://doi.org/10.1080/14613800701871363' },
  'mishra-2014': { title: 'Mishra 2014: ear and improvising go with sight-reading', url: 'https://doi.org/10.1177/0022429413508585' },
  'mishra-2014b': { title: 'Mishra 2014: what improves sight-reading', url: 'https://doi.org/10.1177/0305735612463770' },
  'simmons-duke-2006': { title: 'Simmons & Duke 2006: accuracy gains after sleep', url: 'https://doi.org/10.1177/002242940605400308' },
  'simmons-2012': { title: 'Simmons 2012: practice spread over days', url: 'https://doi.org/10.1177/0022429411424798' },
  'abushanab-bishara-2013': { title: 'Abushanab & Bishara 2013: mixed-order practice', url: 'https://pubmed.ncbi.nlm.nih.gov/23508339/' },
  'kim-2021': { title: 'Kim et al. 2021: dynamics and balance separate experts from amateurs', url: 'https://doi.org/10.1371/journal.pone.0250299' },
};

const STRAND_OF: Record<string, Strand> = {
  tech: 'technique',
  read: 'reading',
  rhythm: 'rhythm',
  expr: 'expression',
  ear: 'ear',
  theory: 'theory',
  sight: 'sight',
  create: 'creative',
  practice: 'practice',
};

function sk(id: string, stage: Stage, title: string, test: string, judge: Judge, needs: string[] = [], refs: string[] = []): Skill {
  const strand = STRAND_OF[id.split('.')[0]];
  if (!strand) throw new Error(`No strand for ${id}`);
  return { id, strand, stage, title, test, judge, needs, refs };
}

export const SKILLS: Skill[] = [
  // Stage 1: first steps.
  sk('tech.posture', 1, 'Sitting at the piano', 'Sits centred at middle C on the front half of the bench, forearms level with the keys and feet flat on the floor.', 'teacher', [], ['bragge-2006']),
  sk('tech.hand-shape', 1, 'Hand shape', 'Plays on the fingertips with a rounded hand, firm knuckles and the thumb resting on its side.', 'teacher', ['tech.posture'], ['bragge-2006']),
  sk('tech.finger-numbers', 1, 'Finger numbers', 'Names the number of any finger on either hand.', 'app'),
  sk('tech.free-arm', 1, 'A free arm', 'Plays with loose shoulders and wrists, letting the weight of the arm into the keys.', 'teacher', ['tech.hand-shape'], ['bragge-2006']),
  sk('tech.five-finger', 1, 'One finger per key', 'Plays C to G and back with fingers 1 to 5 in each hand, evenly, at quarter note = 80.', 'app', ['tech.finger-numbers', 'read.middle-c']),
  sk('read.black-groups', 1, 'Black key groups', 'Finds every group of two and of three black keys.', 'app'),
  sk('read.white-keys', 1, 'White key names', 'Names and finds any white key.', 'app', ['read.black-groups', 'theory.alphabet']),
  sk('read.middle-c', 1, 'Middle C', 'Finds middle C at once.', 'app', ['read.white-keys']),
  sk('read.treble-c', 1, 'The treble staff', 'Names and plays C to G above middle C from the treble staff.', 'app', ['read.middle-c', 'theory.staff']),
  sk('read.bass-c', 1, 'The bass staff', 'Names and plays C to G an octave below middle C from the bass staff.', 'app', ['read.treble-c']),
  sk('read.grand-staff', 1, 'The grand staff', 'Shows where middle C sits between the staves and which hand reads each staff.', 'app', ['read.bass-c']),
  sk('read.steps-skips', 1, 'Steps and skips', 'Tells a step from a skip on the staff and plays both without looking down.', 'app', ['read.treble-c']),
  sk('read.from-staff', 1, 'Playing from the staff', 'Plays a short piece from the staff alone, with no falling notes or lit keys.', 'app', ['read.grand-staff', 'read.steps-skips', 'rhythm.note-values'], ['wilson-pfeiffer-2023', 'zhang-liu-2026']),
  sk('rhythm.pulse', 1, 'A steady beat', 'Plays along with a steady beat and keeps going after a slip.', 'app', [], ['lappe-2018']),
  sk('rhythm.note-values', 1, 'Quarter, half and whole notes', 'Holds quarter, half and whole notes for one, two and four beats while the beat goes on.', 'app', ['rhythm.pulse']),
  sk('rhythm.counting', 1, 'Counting aloud', 'Counts the beats aloud while playing.', 'teacher', ['rhythm.note-values']),
  sk('rhythm.four-four', 1, 'Bars and 4/4 time', 'Plays in 4/4 with every bar the same length and the first beat the strongest.', 'app', ['rhythm.note-values']),
  sk('rhythm.rests', 1, 'Rests', 'Counts through quarter, half and whole rests and comes back in on time.', 'app', ['rhythm.four-four'], ['abrsm-initial', 'abrsm-1']),
  sk('ear.high-low', 1, 'High and low', 'Says whether the second of two notes is higher or lower.', 'app'),
  sk('ear.pulse', 1, 'Tapping the pulse', 'Taps in time with music the app plays.', 'app', ['rhythm.pulse'], ['abrsm-initial']),
  sk('theory.alphabet', 1, 'The musical alphabet', 'Says the letters A to G up and down from any letter.', 'app'),
  sk('theory.staff', 1, 'Lines, spaces and clefs', 'Answers questions on lines, spaces and what the two clefs show.', 'app'),
  sk('practice.daily', 1, 'A little most days', 'Practises on most days of the week, in short spells.', 'app', [], ['simmons-duke-2006', 'simmons-2012']),
  sk('practice.slow-first', 1, 'Slow and right first', 'Learns new music slowly enough to play it right before raising the tempo.', 'app', [], ['duke-2009']),
  sk('practice.rest', 1, 'Breaks and pain', 'Takes breaks, and stops and asks the teacher when anything hurts.', 'app', [], ['bragge-2006']),

  // Stage 2: RCM Preparatory A.
  sk('tech.legato', 2, 'Legato', 'Joins notes smoothly: each key comes up as the next goes down.', 'midi', ['tech.five-finger'], ['rcm-prep-a', 'abrsm-initial']),
  sk('tech.staccato', 2, 'Staccato', 'Plays short, detached notes by letting each key spring back at once.', 'midi', ['tech.five-finger'], ['rcm-prep-a', 'abrsm-initial']),
  sk('tech.pentascales-a', 2, 'Pentascales in C, G, D and A minor', 'Plays the five-finger patterns of C, G and D major and A minor up and down with a closing chord, each hand alone, legato and staccato, at quarter note = 100.', 'app', ['tech.legato', 'tech.staccato', 'theory.pentascale'], ['rcm-prep-a']),
  sk('tech.c-triad', 2, 'The C major triad', 'Plays the C major triad and its inversions up an octave in each hand, broken at quarter note = 60 and solid at 72.', 'app', ['tech.five-finger', 'theory.triads'], ['rcm-prep-a']),
  sk('tech.shifts', 2, 'Moving to a new position', 'Moves the hand to a new five-finger position during a rest or a long note and lands on time.', 'app', ['tech.five-finger', 'rhythm.rests']),
  sk('tech.hold-under', 2, 'One hand holds', 'Holds a long note or a chord in one hand while the other hand plays a tune.', 'app', ['tech.five-finger', 'read.grand-staff'], ['rcm-prep-a']),
  sk('tech.black-keys', 2, 'Playing black keys', 'Reaches into the keyboard for black keys and keeps the hand in shape.', 'teacher', ['tech.hand-shape', 'theory.sharps-flats']),
  sk('tech.touch', 2, 'Loud and soft touch', 'Plays clearly louder or softer on request by changing the speed of the key.', 'midi', ['tech.free-arm', 'tech.five-finger'], ['kim-2021']),
  sk('read.landmarks', 2, 'Landmark notes', 'Names treble G, bass F, middle C and the Cs an octave either side at a glance.', 'app', ['read.grand-staff']),
  sk('read.intervals', 2, 'Intervals on the staff', 'Reads 2nds to 5ths by their shape on the staff and plays them.', 'app', ['read.steps-skips', 'read.landmarks']),
  sk('read.positions-a', 2, 'Positions around middle C', 'Reads and plays with the right hand from C or G above middle C or from the C above that, and the left hand from C below middle C or with its thumb on middle C.', 'app', ['read.landmarks', 'tech.shifts'], ['rcm-prep-a']),
  sk('read.ledger-c', 2, 'Notes around middle C', 'Reads B, C and D around middle C in either clef, on and beside a ledger line.', 'app', ['read.landmarks']),
  sk('read.accidentals', 2, 'Sharps, flats and naturals', 'Plays a written sharp, flat or natural and keeps it to the end of the bar.', 'app', ['theory.sharps-flats', 'read.treble-c'], ['abrsm-1']),
  sk('read.fingering', 2, 'Following the fingering', 'Plays with the finger numbers written in the music.', 'teacher', ['tech.finger-numbers', 'read.from-staff']),
  sk('rhythm.two-four', 2, '2/4 time', 'Plays in 2/4, feeling two beats in each bar.', 'app', ['rhythm.four-four'], ['abrsm-initial']),
  sk('rhythm.three-four', 2, '3/4 time', 'Plays in 3/4, feeling three beats in each bar with the first the strongest.', 'app', ['rhythm.four-four'], ['rcm-prep-a', 'abrsm-1']),
  sk('rhythm.dotted-half', 2, 'Dotted half notes', 'Holds a dotted half note for three beats.', 'app', ['rhythm.three-four'], ['rcm-prep-a', 'abrsm-1']),
  sk('rhythm.eighths', 2, 'Eighth notes', 'Plays eighth notes evenly, two to a beat, in pairs and in fours.', 'app', ['rhythm.note-values'], ['rcm-prep-a', 'abrsm-initial', 'abrsm-1']),
  sk('expr.f-p', 2, 'Forte and piano', 'Plays f and p so the difference is clear.', 'midi', ['tech.touch'], ['abrsm-initial']),
  sk('expr.articulation', 2, 'Legato and staccato marks', 'Plays slurred notes legato and dotted notes staccato, as written.', 'midi', ['tech.legato', 'tech.staccato'], ['abrsm-initial']),
  sk('ear.step-skip', 2, 'Steps and skips by ear', 'Says whether two notes move by a step or a skip.', 'app', ['ear.high-low']),
  sk('ear.clapback', 2, 'Tapping back a rhythm', 'Taps back a two-bar rhythm in 3/4 or 4/4 after hearing it twice.', 'app', ['ear.pulse', 'rhythm.eighths', 'rhythm.dotted-half'], ['rcm-prep-a', 'abrsm-initial']),
  sk('ear.playback-3', 2, 'Playing back a short tune', 'Plays back a four-note tune made from the first three notes of C or G major, starting on the first or third note.', 'app', ['ear.step-skip', 'tech.five-finger'], ['rcm-prep-a']),
  sk('ear.major-minor', 2, 'Major or minor', 'Says whether a triad is major or minor.', 'app', ['ear.high-low'], ['rcm-prep-a']),
  sk('ear.loud-smooth', 2, 'Loud or quiet, smooth or detached', 'Says whether music is loud or quiet, and smooth or detached.', 'app', ['ear.high-low'], ['abrsm-initial']),
  sk('ear.sing-back', 2, 'Singing back', 'Sings back a one-bar phrase in tune after hearing it.', 'teacher', ['ear.high-low'], ['abrsm-initial']),
  sk('theory.half-whole', 2, 'Half steps and whole steps', 'Finds a half step and a whole step up or down from any key.', 'app', ['read.white-keys']),
  sk('theory.sharps-flats', 2, 'Sharps and flats', 'Names any black key as a sharp and as a flat.', 'app', ['theory.half-whole']),
  sk('theory.pentascale', 2, 'Major and minor pentascales', 'Builds a major or minor five-finger pattern from a given key.', 'app', ['theory.sharps-flats']),
  sk('theory.triads', 2, 'Triads', 'Builds a major or minor triad from the first, third and fifth notes of a pentascale.', 'app', ['theory.pentascale']),
  sk('theory.time-signatures', 2, 'Time signatures', 'Says what the numbers of 2/4, 3/4 and 4/4 mean.', 'app', ['rhythm.two-four', 'rhythm.three-four']),
  sk('sight.rhythm', 2, 'Rhythms at sight', 'Taps one bar of steady beat, then a new two-bar rhythm in 4/4 without stopping.', 'app', ['rhythm.eighths', 'rhythm.rests'], ['rcm-prep-a', 'rcm-prep-b', 'rcm-1']),
  sk('sight.steps', 2, 'Step tunes at sight', 'Plays a new four-note step tune in either hand from the staff, with only the first finger given.', 'app', ['read.positions-a', 'read.from-staff'], ['rcm-prep-a']),
  sk('sight.keep-going', 2, 'Keeping going', 'Plays a new piece through at a steady beat without stopping or going back to fix a slip.', 'app', ['rhythm.pulse', 'read.from-staff'], ['abrsm-initial', 'kopiez-lee-2008']),
  sk('create.improvise', 2, 'Making up a tune', 'Makes up a short tune in a five-finger position over a steady accompaniment.', 'app', ['tech.five-finger', 'rhythm.pulse'], ['mishra-2014', 'mcpherson-1997']),
  sk('create.answer', 2, 'Answering a phrase', 'Plays an answer to a two-bar question that ends on the home note, keeping the beat.', 'app', ['create.improvise'], ['mishra-2014b']),
  sk('practice.hands-separately', 2, 'One hand at a time', 'Learns each hand alone before putting them together.', 'app', ['practice.slow-first'], ['miksza-2007']),
  sk('practice.loop', 2, 'Fixing a hard spot', 'Loops the bar that goes wrong, slowly, until it is right.', 'app', ['practice.slow-first'], ['miksza-2007', 'barry-1992']),
  sk('practice.accurate-reps', 2, 'Right several times running', 'Leaves a loop only after playing it right several times in a row.', 'app', ['practice.loop'], ['duke-2009']),
  sk('practice.tempo-steps', 2, 'Speeding up in steps', 'Raises the tempo a step at a time once a passage is accurate.', 'app', ['practice.accurate-reps'], ['miksza-2007']),

  // Stage 3: RCM Preparatory B, ABRSM Initial.
  sk('tech.pentascales-b', 3, 'Pentascales in D, A, F, E minor and D minor', 'Plays the five-finger patterns of D, A and F major and E and D minor in eighth notes, legato and staccato, each hand alone, at quarter note = 60.', 'app', ['tech.pentascales-a', 'rhythm.eighths'], ['rcm-prep-b']),
  sk('tech.thumb-under', 3, 'Thumb under', 'Passes the thumb under the third finger with no bump in the sound.', 'app', ['tech.legato'], ['rcm-prep-b']),
  sk('tech.scales-1oct', 3, 'One-octave scales', 'Plays C and G major and A and D minor one octave, each hand alone, legato, in even eighth notes at quarter note = 60.', 'app', ['tech.thumb-under', 'theory.major-scale', 'theory.minor-scale'], ['rcm-prep-b', 'abrsm-initial']),
  sk('tech.contrary-1oct', 3, 'Contrary motion', 'Plays C major in contrary motion from a shared C, hands together, a fifth and then an octave, at quarter note = 60.', 'app', ['tech.scales-1oct', 'tech.hands-together'], ['abrsm-initial', 'rcm-prep-b', 'abrsm-1']),
  sk('tech.broken-triads', 3, 'Broken triads and arpeggios', 'Plays broken tonic triads with inversions in C and G major and A minor, and C major and D minor arpeggios over a fifth, each hand alone.', 'app', ['tech.c-triad', 'theory.inversions'], ['rcm-prep-b', 'abrsm-initial']),
  sk('tech.hands-together', 3, 'Hands together', 'Plays a piece where the hands move at the same time in different rhythms, keeping the beat.', 'app', ['practice.hands-separately', 'rhythm.eighths', 'tech.hold-under']),
  sk('tech.balance', 3, 'Melody over accompaniment', 'Plays the melody louder than the accompaniment in the other hand.', 'teacher', ['tech.touch', 'tech.hands-together'], ['kim-2021']),
  sk('read.positions-b', 3, 'G position', 'Reads and plays with the right hand from the G above middle C and the left hand from the G below it.', 'app', ['read.positions-a', 'read.intervals'], ['rcm-prep-b']),
  sk('read.hands-split', 3, 'A tune shared between the hands', 'Reads a melody that passes from one hand to the other on the grand staff.', 'app', ['read.positions-a'], ['rcm-prep-b', 'rcm-1']),
  sk('read.hands-together', 3, 'Reading both staves', 'Reads both staves at once in a hands-together piece.', 'app', ['read.grand-staff', 'tech.hands-together']),
  sk('read.key-signatures', 3, 'Playing in a key', 'Plays every F as F sharp in G major and every B as B flat in F major.', 'app', ['read.accidentals', 'theory.key-signatures'], ['abrsm-1', 'rcm-1']),
  sk('rhythm.ties', 3, 'Ties', 'Holds a tied note to the end of the second note without playing it again.', 'app', ['rhythm.note-values']),
  sk('rhythm.pickup', 3, 'Upbeats', 'Starts a piece on an upbeat, counting the missing beats first.', 'app', ['rhythm.three-four']),
  sk('expr.mf-mp', 3, 'Mezzo forte and mezzo piano', 'Plays four clear levels from p to f, with mp and mf between.', 'midi', ['expr.f-p'], ['abrsm-1']),
  sk('expr.hairpins', 3, 'Crescendo and diminuendo', 'Grows louder or softer gradually through a hairpin.', 'midi', ['expr.mf-mp'], ['abrsm-1']),
  sk('expr.accents', 3, 'Accents', 'Plays an accented note clearly louder than the notes around it.', 'midi', ['expr.f-p'], ['abrsm-1']),
  sk('expr.slurs', 3, 'Slurs and phrase ends', 'Joins the notes under a slur and lifts at its end.', 'midi', ['expr.articulation'], ['abrsm-1']),
  sk('ear.playback-minor', 3, 'Playing back in a minor key', 'Plays back a four-note tune from the first three notes of C or G major or A minor.', 'app', ['ear.playback-3', 'ear.major-minor'], ['rcm-prep-b']),
  sk('ear.metre', 3, 'Two or three time', 'Taps the pulse with the strong beats and says whether the music is in two or three time.', 'app', ['ear.pulse', 'rhythm.three-four'], ['abrsm-1']),
  sk('ear.pitch-change', 3, 'Spotting a changed note', 'Hears a phrase twice and says whether the note that changed came near the beginning or the end.', 'app', ['ear.high-low'], ['abrsm-1']),
  sk('ear.changes', 3, 'Sudden or gradual', 'Says whether the dynamics change suddenly or gradually, and whether the notes are smooth or detached.', 'app', ['ear.loud-smooth'], ['abrsm-1']),
  sk('theory.major-scale', 3, 'The major scale', 'Builds a major scale from whole and half steps.', 'app', ['theory.pentascale'], ['rcm-prep-b']),
  sk('theory.minor-scale', 3, 'The natural minor scale', 'Builds the natural minor scales of A, D and E.', 'app', ['theory.major-scale'], ['rcm-prep-b', 'abrsm-initial']),
  sk('theory.key-signatures', 3, 'Key signatures', 'Names the key signatures of C, G, D and F major.', 'app', ['theory.major-scale']),
  sk('theory.inversions', 3, 'Inversions', 'Names a triad in root position, first inversion and second inversion.', 'app', ['theory.triads'], ['rcm-prep-b']),
  sk('theory.primary-chords', 3, 'Chords I and V', 'Finds the tonic and dominant chords of C and G major.', 'app', ['theory.triads', 'theory.major-scale']),
  sk('theory.terms', 3, 'Terms and signs', 'Says what common tempo, dynamic and articulation terms and signs ask for.', 'app', ['expr.f-p', 'expr.articulation']),
  sk('sight.initial', 3, 'Sight-reading, ABRSM Initial', 'Plays a new four-bar piece in 4/4 or six bars in 2/4, in C major or D minor, one hand at a time in a five-finger position, with f, p, legato and staccato.', 'app', ['sight.keep-going', 'sight.steps', 'rhythm.two-four', 'expr.f-p', 'expr.articulation'], ['abrsm-initial']),
  sk('sight.prep-b', 3, 'Sight-reading, RCM Preparatory B', 'Plays a new short melody divided between the hands, with fingering given only for each hand’s first note.', 'app', ['sight.steps', 'read.hands-split'], ['rcm-prep-b']),
  sk('sight.preview', 3, 'Looking before playing', 'Spends half a minute on the key, the time, the first notes and the hard spots before playing.', 'teacher', ['sight.keep-going'], ['abrsm-initial']),
  sk('create.harmonise', 3, 'Chords I and V under a tune', 'Chooses and plays chord I or V in the left hand under a melody.', 'app', ['theory.primary-chords', 'tech.hands-together']),
  sk('create.by-ear', 3, 'Playing by ear', 'Works out a known tune by ear from a given first note.', 'app', ['ear.step-skip', 'ear.playback-3'], ['mcpherson-1997']),
  sk('practice.listen-back', 3, 'Listening back', 'Records a run, listens back and names one thing to change.', 'app', ['practice.loop'], ['mcpherson-renwick-2001']),
  sk('practice.goal', 3, 'An aim for each session', 'Starts each practice with one clear aim and checks it at the end.', 'teacher', ['practice.daily'], ['miksza-2007', 'hallam-2012']),

  // Stage 4: RCM Level 1, ABRSM Grade 1.
  sk('tech.scales-2oct', 4, 'Two-octave scales', 'Plays C, G and F major and A, E and D minor two octaves, each hand alone, legato, in even eighth notes at quarter note = 69.', 'app', ['tech.scales-1oct', 'theory.harmonic-minor', 'theory.relative-minor'], ['rcm-1', 'abrsm-1']),
  sk('tech.scale-hands-together', 4, 'C major hands together', 'Plays C major one octave with the hands together an octave apart, at quarter note = 60.', 'app', ['tech.scales-1oct', 'tech.hands-together'], ['abrsm-1']),
  sk('tech.contrary-2oct', 4, 'Contrary motion over two octaves', 'Plays C major two octaves in contrary motion at quarter note = 69.', 'app', ['tech.contrary-1oct'], ['rcm-1']),
  sk('tech.chromatic', 4, 'The chromatic scale', 'Plays a one-octave chromatic scale from C, each hand alone, at quarter note = 69.', 'app', ['tech.thumb-under', 'theory.half-whole'], ['rcm-1']),
  sk('tech.arpeggios', 4, 'One-octave arpeggios', 'Plays G major and A minor arpeggios one octave, each hand alone, at quarter note = 58.', 'app', ['tech.broken-triads', 'tech.thumb-under'], ['abrsm-1']),
  sk('tech.triads-l1', 4, 'Tonic triads in six keys', 'Plays broken and solid tonic triads with inversions in C, G and F major and A, E and D minor, each hand alone.', 'app', ['tech.broken-triads', 'theory.relative-minor'], ['rcm-1']),
  sk('tech.pedal', 4, 'The sustain pedal', 'Changes the pedal just after each new harmony, so the sound joins without blurring.', 'teacher', ['tech.legato']),
  sk('read.any-position', 4, 'Any five-finger position', 'Reads in any five-finger position and moves between positions within a piece.', 'app', ['read.positions-b', 'read.key-signatures'], ['abrsm-1']),
  sk('read.wide-range', 4, 'Ledger lines', 'Reads up to two ledger lines above and below each staff.', 'app', ['read.ledger-c']),
  sk('rhythm.dotted-quarter', 4, 'Dotted quarter and eighth', 'Plays a dotted quarter note and an eighth note in time.', 'app', ['rhythm.eighths', 'rhythm.ties'], ['rcm-1']),
  sk('rhythm.six-eight', 4, '6/8 time', 'Plays in 6/8, feeling two beats of three eighth notes each.', 'app', ['rhythm.dotted-quarter']),
  sk('expr.phrase', 4, 'Shaping a phrase', 'Lets a phrase grow towards its high point and fall away at its end.', 'teacher', ['expr.hairpins', 'expr.slurs'], ['kim-2021', 'abrsm-1']),
  sk('expr.character', 4, 'Character', 'Plays each piece in its own character: a dance lightly, a song smoothly.', 'teacher', ['expr.phrase'], ['abrsm-1']),
  sk('ear.thirds', 4, 'Major and minor thirds', 'Names a major or minor third played up or down.', 'app', ['ear.major-minor'], ['rcm-1']),
  sk('ear.clapback-dotted', 4, 'Tapping back dotted rhythms', 'Taps back two or three bars in 3/4 or 4/4 with a dotted quarter and eighth.', 'app', ['ear.clapback', 'rhythm.dotted-quarter'], ['rcm-1']),
  sk('ear.playback-5', 4, 'Playing back five-note tunes', 'Plays back a tune made from the first five notes of C or G major or A minor, starting on the first or fifth note.', 'app', ['ear.playback-minor'], ['rcm-1']),
  sk('ear.sing-phrases', 4, 'Singing back phrases', 'Sings back three two-bar phrases in tune.', 'teacher', ['ear.sing-back'], ['abrsm-1']),
  sk('theory.harmonic-minor', 4, 'The harmonic minor scale', 'Raises the seventh note of a natural minor scale to make the harmonic minor.', 'app', ['theory.minor-scale'], ['rcm-1']),
  sk('theory.relative-minor', 4, 'Relative minors', 'Names A, E and D minor as the relative minors of C, G and F major, with their key signatures.', 'app', ['theory.minor-scale', 'theory.key-signatures'], ['rcm-1']),
  sk('sight.grade-1', 4, 'Sight-reading, ABRSM Grade 1', 'Plays a new piece in 3/4 or 4/4 in G or F major or A minor, in any five-finger position, with dotted half notes, slurs, accents, mf, mp and hairpins.', 'app', ['sight.initial', 'read.any-position', 'rhythm.dotted-half', 'expr.mf-mp', 'expr.accents', 'expr.slurs', 'expr.hairpins'], ['abrsm-1']),
  sk('sight.level-1', 4, 'Sight-reading, RCM Level 1', 'Plays a new four-bar melody in 4/4 divided between the hands, in C, G or F major or A minor.', 'app', ['sight.prep-b', 'read.key-signatures'], ['rcm-1']),
  sk('create.compose', 4, 'A piece of your own', 'Makes up an eight-bar piece of a question and an answer, and plays it the same way twice.', 'teacher', ['create.answer', 'create.harmonise'], ['mishra-2014b']),
  sk('practice.interleave', 4, 'Mixing it up', 'Practises several pieces and sections in one session rather than one thing at a time.', 'app', ['practice.loop'], ['abushanab-bishara-2013']),
  sk('practice.review', 4, 'Keeping pieces up', 'Plays finished pieces again days and weeks later.', 'app', ['practice.daily'], ['simmons-2012']),
  sk('practice.perform', 4, 'Playing it through for someone', 'Plays a piece through for a listener without stopping, as in an exam.', 'teacher', ['sight.keep-going'], ['abrsm-1']),
];

const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export function skillById(id: string): Skill | undefined {
  return BY_ID.get(id);
}
