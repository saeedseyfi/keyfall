// What the practice screen asks the microphone to listen for, and which of the notes it
// hears go to the session. The microphone benchmark (bench/mic.ts) runs the same rules.
import { DETECTION_DELAY_MS } from '../input/pitch';
import type { ScoreNote } from '../music/score';
import { PENDING, type PracticeSession } from './session';

/**
 * The session's input delay while the microphone listens. The detector reports a key about
 * DETECTION_DELAY_MS after it was struck, dated back to the strike, so play mode keeps each
 * note open that much longer, and a frame or so more, or a late but timely key would find
 * its note already missed.
 */
export const MIC_DELAY_MS = DETECTION_DELAY_MS + 25;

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

/** Keys the microphone should listen hardest for now. */
export function micExpected(s: PracticeSession): number[] {
  const step = s.currentStep();
  if (step) return step.ids.filter((id) => !s.stepHit.has(id)).map((id) => s.score.notes[id].midi);
  return pendingUserNotes(s, s.pos - 0.25, s.pos + 0.75).map((n) => n.midi);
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
 * a stray detection must not cost the player a mistake.
 */
export function micAccepts(s: PracticeSession, midi: number, sure: boolean, time: number, reach = MIC_REACH): boolean {
  if (s.wouldCredit(midi, time)) return true;
  const range = s.userRange;
  return sure && range !== null && midi >= range[0] - reach && midi <= range[1] + reach;
}
