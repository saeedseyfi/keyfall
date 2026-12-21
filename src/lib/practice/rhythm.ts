// Judges a rhythm tapped on any key against the rhythm asked for.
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

/** A tap's time in ms, and whether the microphone heard it. */
export interface Tap {
  time: number;
  mic: boolean;
}

/**
 * The tap times to judge. A microphone also hears taps on the screen and on keys, so its taps
 * count only when there are no others.
 */
export function tapTimes(taps: readonly Tap[]): number[] {
  const others = taps.some((t) => !t.mic);
  return taps.filter((t) => !others || !t.mic).map((t) => t.time);
}

/**
 * Matches taps (ms) to a rhythm's onsets (beats). Anchored, tap times count from beat 0 of
 * the rhythm, as after a count-in. Otherwise the first tap stands for the first note and the
 * tempo may stretch by up to a fifth either way, as when tapping back a rhythm from memory.
 */
export function judgeTaps(onsets: number[], taps: number[], msPerBeat: number, windows: Windows, anchored: boolean): TapResult {
  const sorted = [...taps].sort((a, b) => a - b);
  let stretch = 1;
  let expected = onsets.map((b) => b * msPerBeat);
  let times = sorted;
  if (!anchored && onsets.length && sorted.length) {
    const span = (onsets[onsets.length - 1] - onsets[0]) * msPerBeat;
    if (sorted.length >= 2 && span > 0) stretch = Math.max(0.8, Math.min(1.25, (sorted[sorted.length - 1] - sorted[0]) / span));
    expected = onsets.map((b) => (b - onsets[0]) * msPerBeat * stretch);
    times = sorted.map((t) => t - sorted[0]);
  }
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
