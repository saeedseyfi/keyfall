// How long sound takes out of the speaker and back in through the microphone. Judging a
// player against the clicks allows for it, as they play with what they hear.

/** The longest it can take, ms. */
export const MOST = 400;
/** Tones that must come through for the measure to hold. */
const ENOUGH = 3;
/** Clocks may disagree by this much, ms. */
const EARLY = 30;

export interface Timed {
  midi: number;
  at: number;
}

/** The middle delay between tones played and heard, in ms, or null when too few came through. */
export function roundTrip(played: Timed[], heard: Timed[]): number | null {
  const late = played.flatMap(({ midi, at }) => {
    const hit = heard.find((h) => h.midi === midi && h.at > at - EARLY && h.at < at + MOST);
    return hit ? [hit.at - at] : [];
  });
  if (late.length < ENOUGH) return null;
  late.sort((a, b) => a - b);
  return Math.max(0, late[Math.floor(late.length / 2)]);
}
