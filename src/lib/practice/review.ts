// A second look at a run played in time through the microphone. The live detector has a tenth
// of a second to decide and misses about one note in fourteen of a faultless run; its
// recording, read whole against the score (takes/judge.ts), hardly any. So a run's result
// counts the notes heard either way.
import type { Score } from '../music/score';
import { sliceScore } from '../notation/pages';
import { Ear } from '../takes/hear';
import { read } from '../takes/judge';
import { emptyStats, type NoteTiming, type Stats, type Windows } from './session';

export interface Run {
  score: Score;
  /** Whether a note is the player's. */
  isUser: (id: number) => boolean;
  /** The beats played. */
  from: number;
  to: number;
  msPerBeat: number;
  windows: Windows;
  /** The notes heard while it was played. */
  live: NoteTiming[];
  /** When the first beat falls in the recording, in ms, as far as is known. */
  startMs: number;
  /** The player spoke over it, so keys that belong nowhere may be the voice's and don't count. */
  aloud?: boolean;
}

export interface Review {
  stats: Stats;
  timing: NoteTiming[];
  /** The beats of missed notes and wrong keys. */
  slips: number[];
}

const EPS = 1e-6;
/** How far off the recording's times can be, in ms. */
const SLACK_MS = 30;

const middle = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];

export function review(recording: { samples: Int16Array; rate: number }, run: Run): Review | null {
  const { score, from, to, msPerBeat, windows } = run;
  const mine = score.notes.filter((n) => run.isUser(n.id) && n.start >= from - EPS && n.start < to - EPS);
  const ear = new Ear(recording.samples, recording.rate);
  if (!mine.length || !ear.attacks.length) return null;
  const { score: part, ids } = sliceScore({ ...score, notes: mine }, from, to);
  const reading = read(ear, part, 60000 / msPerBeat);

  // The recording's clock is only roughly known; the notes heard live as well tell it exactly.
  const heard = new Map(reading.notes.map((n) => [ids[n.id], n]));
  const due = (id: number) => (score.notes[id].start - from) * msPerBeat;
  const shifts = run.live.flatMap(({ id, offsetMs }) => {
    const at = heard.get(id)?.at;
    return at === undefined ? [] : [at * 1000 - due(id) - offsetMs];
  });
  const zero = shifts.length >= 3 ? middle(shifts) : run.startMs;

  const stats = emptyStats();
  const timing: NoteTiming[] = [];
  const slips: number[] = [];
  const live = new Map(run.live.map((t) => [t.id, t.offsetMs]));
  for (const n of mine) {
    const h = heard.get(n.id);
    let offsetMs = live.get(n.id);
    if (offsetMs === undefined && h?.at !== undefined && (h.verdict === 'right' || h.verdict === 'unsure')) {
      const off = h.at * 1000 - zero - due(n.id);
      if (Math.abs(off) <= windows.ok + SLACK_MS) {
        // One that can't be told from another struck with it counts neither way.
        if (h.verdict === 'unsure') continue;
        offsetMs = off;
      }
    }
    if (offsetMs === undefined) {
      stats.missed++;
      slips.push(n.start);
      if (h?.verdict === 'wrong' && !run.aloud) stats.wrong++;
      continue;
    }
    const abs = Math.abs(offsetMs);
    stats.hit++;
    stats[abs <= windows.perfect ? 'perfect' : abs <= windows.good ? 'good' : 'ok']++;
    stats.offsetSum += offsetMs;
    timing.push({ id: n.id, offsetMs });
  }
  for (const x of run.aloud ? [] : reading.extra) {
    stats.wrong++;
    slips.push(from + x.beat);
  }
  return { stats, timing, slips };
}
