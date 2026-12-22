// Single keys as answers, for the drills that ask for one key at a time. Through the
// microphone a key's partials can be heard as keys of their own, some of them before the key
// itself, so what is heard within a moment is taken as one press.
import { input, type NoteEvent } from './hub';

/** How long the keys heard for one press keep coming, in ms. */
export const MOMENT_MS = 90;

/**
 * Calls `answered` for each press, with the key and whether it is one asked for. Through the
 * microphone a right key counts if it is strong beside the others of its moment, at once. A
 * wrong one counts if the microphone is sure of it and no right one comes within the moment.
 */
export function onAnswer(isRight: (midi: number) => boolean, answered: (e: NoteEvent, right: boolean) => void): () => void {
  let slip: ReturnType<typeof setTimeout> | undefined;
  let until = -Infinity;
  const off = input.subscribe((e) => {
    if (!e.on) return;
    const right = isRight(e.midi);
    if (e.source === 'midi') return answered(e, right);
    // The rest of a press that was right.
    if (e.time < until) return;
    if (right && e.strong) {
      clearTimeout(slip);
      slip = undefined;
      until = e.time + MOMENT_MS;
      answered(e, true);
    } else if (!right && e.sure && slip === undefined) {
      slip = setTimeout(() => {
        slip = undefined;
        answered(e, false);
      }, MOMENT_MS);
    }
  });
  return () => {
    off();
    clearTimeout(slip);
  };
}
