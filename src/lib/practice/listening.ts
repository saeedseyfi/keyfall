// What the practice screen asks the microphone to listen for, and which of the notes it
// hears go to the session. The microphone benchmark (bench/mic.ts) runs the same rules.
import type { ScoreNote } from '../music/score';
import { PENDING, type PracticeSession } from './session';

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
 * Whether a key the microphone heard at clock time `time` is judged. A key that would be
 * credited to a note always is. Any other key is judged, and so counts as a wrong note,
 * only when the detector is sure of it: a stray detection must not cost the player a mistake.
 */
export function micAccepts(s: PracticeSession, midi: number, sure: boolean, time: number): boolean {
  return sure || s.wouldCredit(midi, time);
}
