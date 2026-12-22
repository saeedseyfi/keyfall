// Judges a rhythm played on one key against the rhythm asked for.
import type { Windows } from './session';

export interface TapResult {
  /** Each note's offset in ms (positive when late), or null when no tap matched it. */
  offsets: (number | null)[];
  perfect: number;
  good: number;
  ok: number;
  missed: number;
  /** Taps that matched no note. */
  extra: number;
  /** Scored like Play mode: timing points over the notes, with extra taps counting half a note. */
  accuracy: number;
  /** How much slower (above 1) or faster the taps went than the tempo asked for. */
  stretch: number;
}

/** The fastest and slowest a rhythm may be played back, against its tempo. */
export const STRETCH = [0.8, 1.25];

/**
 * Matches taps (ms) to a rhythm's onsets (beats). Anchored, tap times count from beat 0 of
 * the rhythm, as after a count-in. Otherwise, as when a rhythm is played back from memory, it
 * may start anywhere and go a little slower or faster (STRETCH): any two taps can stand for
 * any two notes, and the pair that makes the most of the rest fit is taken.
 */
export function judgeTaps(onsets: number[], taps: number[], msPerBeat: number, windows: Windows, anchored: boolean): TapResult {
  const times = [...taps].sort((a, b) => a - b);
  const at = (from: number, stretch: number) => match(onsets.map((b) => from + b * msPerBeat * stretch), times, windows, stretch);
  if (anchored || !onsets.length || !times.length) return at(0, 1);
  let best = at(times[0] - onsets[0] * msPerBeat, 1);
  let free = best;
  for (let i = 0; i < onsets.length; i++) {
    for (let j = i + 1; j < onsets.length; j++) {
      for (let a = 0; a < times.length; a++) {
        for (let b = a + 1; b < times.length; b++) {
          const stretch = (times[b] - times[a]) / ((onsets[j] - onsets[i]) * msPerBeat);
          if (stretch < 0.4 || stretch > 2.5) continue;
          const r = at(times[a] - onsets[i] * msPerBeat * stretch, stretch);
          if (r.accuracy > free.accuracy + 1e-9) free = r;
          if (stretch >= STRETCH[0] && stretch <= STRETCH[1] && r.accuracy > best.accuracy + 1e-9) best = r;
        }
      }
    }
  }
  // The right rhythm at quite another tempo is worth half.
  return free.accuracy >= 0.8 && free.accuracy > best.accuracy + 0.1 ? { ...free, accuracy: free.accuracy / 2 } : best;
}

function match(expected: number[], times: number[], windows: Windows, stretch: number): TapResult {
  const used = new Set<number>();
  const offsets = expected.map((e) => {
    let best = -1;
    for (let j = 0; j < times.length; j++) {
      if (used.has(j) || Math.abs(times[j] - e) > windows.ok) continue;
      if (best < 0 || Math.abs(times[j] - e) < Math.abs(times[best] - e)) best = j;
    }
    if (best < 0) return null;
    used.add(best);
    return times[best] - e;
  });
  const hit = offsets.filter((o): o is number => o !== null).map(Math.abs);
  const perfect = hit.filter((a) => a <= windows.perfect).length;
  const good = hit.filter((a) => a > windows.perfect && a <= windows.good).length;
  const ok = hit.length - perfect - good;
  const missed = offsets.length - hit.length;
  const extra = times.length - used.size;
  const total = offsets.length + extra * 0.5;
  const accuracy = total === 0 ? 0 : Math.max(0, Math.min(1, (perfect + good * 0.85 + ok * 0.6) / total));
  return { offsets, perfect, good, ok, missed, extra, accuracy, stretch };
}
