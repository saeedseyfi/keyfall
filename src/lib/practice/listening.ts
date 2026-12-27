// What the practice screen asks the microphone to listen for, and which of the notes it
// hears go to the session. The microphone benchmark (bench/mic.ts) runs the same rules.
import { DEFAULT_TUNING, DETECTION_DELAY_MS } from '../input/pitch';
import type { ScoreNote } from '../music/score';
import { PENDING, type PracticeSession } from './session';

/**
 * The session's input delay while the microphone listens. The detector reports most keys about
 * DETECTION_DELAY_MS after they were struck, and one of a low chord up to `lateMs` after, dated
 * back to the strike. Play mode keeps each note open that much longer, and a frame or so more,
 * or a late but timely key would find its note already missed.
 */
export const MIC_DELAY_MS = DEFAULT_TUNING.lateMs + 25;

/** Notes the player still has to play with onsets in [from, to]. */
export function pendingUserNotes(s: PracticeSession, from: number, to: number): ScoreNote[] {
  const out: ScoreNote[] = [];
  const notes = s.score.notes;
  for (let i = s.lowerBound(from); i < notes.length && notes[i].start <= to; i++) {
    const n = notes[i];
    if (s.isUser[n.id] && s.status[n.id] === PENDING) out.push(n);
  }
  return out;
}

/** What the microphone listens hardest for: the keys to play now, and those of them that belong to one chord. */
export interface MicExpected {
  keys: number[];
  chord: number[];
}

/**
 * What the microphone should listen hardest for now. The keys of a chord stay in it until the
 * last of them is heard: to the detector, any other key that sounds may be a wrong one.
 */
export function micExpected(s: PracticeSession): MicExpected {
  const midis = (notes: ScoreNote[]) => [...new Set(notes.map((n) => n.midi))];
  const step = s.currentStep();
  if (step) {
    const chord = midis(step.ids.map((id) => s.score.notes[id]));
    return { keys: chord, chord };
  }
  const from = s.pos - s.missLag();
  const pending = pendingUserNotes(s, from, s.pos + 0.75);
  const heardTo = s.pos - (DETECTION_DELAY_MS / 1000) * s.beatsPerSecond;
  const chord = chordNear(s, heardTo, from, s.pos + 0.75);
  if (!chord.some((n) => pending.includes(n))) return { keys: midis(pending), chord: [] };
  return { keys: midis([...chord, ...pending]), chord: midis(chord) };
}

/** The player's chord that starts nearest to beat `at`, of those in [from, to]. */
function chordNear(s: PracticeSession, at: number, from: number, to: number): ScoreNote[] {
  let chord: ScoreNote[] = [];
  const notes = s.score.notes;
  for (let i = s.lowerBound(from); i < notes.length && notes[i].start <= to; i++) {
    const n = notes[i];
    if (!s.isUser[n.id]) continue;
    const start = chord[0]?.start ?? Infinity;
    if (Math.abs(n.start - start) < 1e-6) chord.push(n);
    else if (Math.abs(n.start - at) < Math.abs(start - at)) chord = [n];
  }
  return chord;
}

/**
 * How far beyond the player's notes in the piece, in semitones, a key the detector is sure
 * of still counts as a wrong note. Further off it is more likely the thump of a key, a
 * partial or a voice than a slip of the hand.
 */
export const MIC_REACH = 12;

/**
 * Whether a key the microphone heard at clock time `time` is judged. A key that would be
 * credited to a note always is. Any other key is judged, and so counts as a wrong note,
 * only when the detector is sure of it and it lies within `reach` of the player's notes:
 * a stray detection must not cost the player a mistake. With no `reach`, none is: the player
 * says the names or counts aloud, and a voice makes keys the detector is sure of.
 */
export function micAccepts(s: PracticeSession, midi: number, sure: boolean, time: number, reach: number | null = MIC_REACH): boolean {
  if (s.wouldCredit(midi, time)) return true;
  const range = s.userRange;
  return sure && reach !== null && range !== null && midi >= range[0] - reach && midi <= range[1] + reach;
}
