// Plays songs with a learner's slips from the Iowa piano's recordings, and measures how well
// src/lib/takes reads the finished recording: `npm run bench:takes`.
import type { Score, SongDef } from '../src/lib/music/score';
import { scoreOf } from '../src/lib/music/parse';
import { hasTouchMarks, type TouchResult } from '../src/lib/practice/touch';
import { Ear } from '../src/lib/takes/hear';
import { read, type Verdict } from '../src/lib/takes/judge';
import { runOf } from '../src/lib/takes/report';
import { CONDITIONS, mix, random, scaled, seedOf, songDefs, withNoise, type Note } from './mic';

export interface Slips {
  /** Share of notes left out, and played on a neighbouring key instead. */
  missed: number;
  wrong: number;
  /** Times the player stops for one to three seconds, and goes back to repeat up to a bar. */
  stops: number;
  restarts: number;
  /** Tempo over the written one, how far it wanders, and how unevenly each chord lands, in seconds. */
  tempo: number;
  drift: number;
  uneven: number;
}

export const FAULTLESS: Slips = { missed: 0, wrong: 0, stops: 0, restarts: 0, tempo: 1, drift: 0.02, uneven: 0 };
export const LEARNER: Slips = { missed: 0.04, wrong: 0.06, stops: 1, restarts: 1, tempo: 0.8, drift: 0.08, uneven: 0.03 };
/** Every key right, by less even hands. */
export const UNEVEN: Slips = { missed: 0, wrong: 0, stops: 0, restarts: 0, tempo: 0.9, drift: 0.05, uneven: 0.03 };

/** A step of the music, from one chord to the next: its beats, and how many of them a key is held for. */
interface Written {
  beats: number;
  held: number;
}

/** Rhythms a learner misreads: the beats a step takes instead. */
export const MISREADINGS: Record<string, (s: Written, dotted: boolean) => number> = {
  'eighths as quarters': ({ beats }) => (beats === 0.5 ? 1 : beats),
  'dotted rhythms even': ({ beats }, dotted) => (dotted && (beats === 1.5 || beats === 0.5) ? 1 : beats),
  'half notes cut short': ({ beats, held }) => (beats === 2 && held >= 2 ? 1 : beats),
  'long notes a beat short': ({ beats, held }) => (beats >= 3 && held >= beats ? beats - 1 : beats),
  'rests skipped': ({ beats, held }) => Math.min(beats, held),
};

/** The steps of a score, with the beats each takes in a misreading, or as written. */
function stepsOf(score: Score, misreading?: string) {
  const starts = [...new Set(score.notes.map((n) => n.start))];
  const steps = starts.map((from, i) => {
    const to = starts[i + 1] ?? score.length;
    const ends = score.notes.filter((n) => n.start <= from && n.start + n.dur > from).map((n) => n.start + n.dur);
    return { from, to, beats: to - from, held: Math.min(to - from, Math.max(...ends) - from) };
  });
  const dotted = steps.some((s) => s.beats === 1.5);
  return steps.map((s) => ({ ...s, takes: misreading ? MISREADINGS[misreading](s, dotted) : s.beats }));
}

/** Whether a piece has a rhythm often enough to misread it throughout: twice before its last note. */
const canMisread = (score: Score, misreading: string) => stepsOf(score, misreading).slice(0, -1).filter((s) => s.takes !== s.beats).length >= 2;

export interface Performance {
  notes: Note[];
  rate: number;
  samples: Float32Array;
  /** By score note id: how it was played, in the last go at it. */
  truth: ('right' | 'missed' | number)[];
  stops: number[];
  restarts: number[];
  /** Score note ids by when they sounded, in seconds. */
  at: number[];
}

/** One performance of a song: `expressive` with its dynamics and articulation, else at one level with slurs broken and staccato held. */
export function perform(def: SongDef, slips: Slips, seed: number, expressive = true, misreading?: string): Performance {
  const score = scoreOf(def);
  const rand = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
  const steps = stepsOf(score, misreading);
  const starts = steps.map((s) => s.from);
  const inner = starts.slice(2, -1);
  const draw = (n: number) => Array.from({ length: Math.min(n, inner.length) }, () => inner[Math.floor(rand() * inner.length)]);
  const stops = new Set(draw(slips.stops));
  const backs = new Set(draw(slips.restarts));
  const truth: Performance['truth'] = score.notes.map(() => {
    const r = rand();
    return r < slips.missed ? 'missed' : r < slips.missed + slips.wrong ? 0 : 'right';
  });
  const notes: Note[] = [];
  const at: number[] = [];
  let clock = 1.2;
  let pace = 0;
  const pauses: number[] = [];
  const restarts: number[] = [];
  const play = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const { from: beat, beats, takes } = steps[i];
      pace = 0.8 * pace + slips.drift * gauss() * 0.6;
      const spb = 60 / (score.bpm * slips.tempo * (1 + pace));
      const land = slips.uneven && slips.uneven * gauss();
      for (const n of score.notes) {
        if (n.start !== beat || truth[n.id] === 'missed' || n.midi < 36 || n.midi > 96) continue;
        const on = clock + land + 0.008 * gauss();
        let midi = n.midi;
        if (truth[n.id] !== 'right') {
          const off = 1 + Math.floor(rand() * 2);
          midi = n.midi + (rand() < 0.5 ? -off : off);
          if (midi < 36 || midi > 96) midi = 2 * n.midi - midi;
          truth[n.id] = midi;
        }
        at[n.id] = on;
        const lasts = (n.dur <= beats ? (n.dur * takes) / beats : n.dur + takes - beats) * spb;
        const held = expressive && n.staccato ? 0.4 * lasts : !expressive && n.slur !== undefined ? 0.55 * lasts : lasts - 0.01;
        notes.push({ midi, on, off: Math.max(on + 0.08, on + held), velocity: expressive ? 45 * ((n.loud ?? 0.66) - 0.66) + (n.accent ? 5 : 0) : 0 });
      }
      clock += takes * spb;
    }
  };
  let done = 0;
  for (let i = 0; i < starts.length; i++) {
    if (stops.has(starts[i])) {
      play(done, i);
      done = i;
      pauses.push(clock);
      clock += 1 + 2 * rand();
    }
    if (backs.has(starts[i]) && i > done) {
      play(done, i);
      restarts.push(clock);
      clock += 0.3 + 0.7 * rand();
      done = Math.max(0, i - 1 - Math.floor(rand() * 6));
    }
  }
  play(done, starts.length);
  notes.sort((a, b) => a.on - b.on);
  const { rate, samples } = mix(notes, (n) => Math.pow(10, (n.velocity + 4 * rand() - 2) / 20));
  return { notes, rate, samples, truth, stops: pauses, restarts, at };
}

/** The recording a phone would keep of it: half the rate, 16 bits, in a condition's room. */
export function taped(p: Pick<Performance, 'samples' | 'rate'>, condition: string, seed: number): { samples: Int16Array; rate: number } {
  const c = CONDITIONS.find((x) => x.name === condition)!;
  const x = scaled(withNoise(p.samples, p.rate, c.snr, seed % 240), c.gain);
  const samples = new Int16Array(x.length >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.max(-32768, Math.min(32767, Math.round(((x[2 * i] + x[2 * i + 1]) / 2) * 32767)));
  return { samples, rate: p.rate / 2 };
}

export interface TakeTask {
  id: string;
  condition: string;
  kind: 'faultless' | 'learner' | 'flat' | 'uneven' | 'misread';
  /** One of MISREADINGS. */
  misreading?: string;
}

export interface TakeResult {
  /** Notes by how they were played and how they were read. */
  notes: Record<'right' | 'missed' | 'wrong', Record<Verdict, number>>;
  accuracy: number;
  extra: number;
  stops: [found: number, made: number];
  restarts: [found: number, made: number];
  touch: TouchResult;
  /** Steps read as in time, and all of them. */
  inTime: [right: number, total: number];
  /** Whether it counts as a good run of a piece, and whether the length named as misread was. */
  good: boolean;
  named: boolean;
}

/** Rooms to play uneven and misread rhythms in: only the timing is measured there. */
const RHYTHM_ROOMS = ['quiet room', 'noisy room'];

export function takeTasks(): TakeTask[] {
  return songDefs().flatMap((def) => {
    const score = scoreOf(def);
    const misreadings = Object.keys(MISREADINGS).filter((m) => canMisread(score, m));
    return CONDITIONS.flatMap(({ name: condition }): TakeTask[] => [
      { id: def.id, condition, kind: 'faultless' },
      { id: def.id, condition, kind: 'learner' },
      ...(hasTouchMarks(score) ? [{ id: def.id, condition, kind: 'flat' as const }] : []),
      ...(RHYTHM_ROOMS.includes(condition)
        ? [{ id: def.id, condition, kind: 'uneven' as const }, ...misreadings.map((misreading) => ({ id: def.id, condition, kind: 'misread' as const, misreading }))]
        : []),
    ]);
  });
}

export function runTake({ id, condition, kind, misreading }: TakeTask): TakeResult {
  const def = songDefs().find((d) => d.id === id)!;
  const seed = seedOf(id);
  const score = scoreOf(def);
  const slips = { faultless: FAULTLESS, flat: FAULTLESS, learner: LEARNER, uneven: UNEVEN, misread: UNEVEN }[kind];
  const p = perform(def, slips, seed, kind !== 'flat', misreading);
  const { samples, rate } = taped(p, condition, seed);
  const r = read(new Ear(samples, rate), score, def.bpm);
  const none = () => ({ right: 0, unsure: 0, missed: 0, wrong: 0 });
  const notes = { right: none(), missed: none(), wrong: none() };
  for (const n of r.notes) {
    const played = p.truth[n.id];
    notes[typeof played === 'number' ? 'wrong' : played][n.verdict]++;
  }
  const m = r.rhythm?.misread;
  return {
    notes,
    accuracy: r.accuracy,
    extra: r.extra.length,
    stops: [r.stops.length, p.stops.length],
    restarts: [r.restarts.length, p.restarts.length],
    touch: r.touch,
    inTime: [r.rhythm?.right ?? 0, r.rhythm?.total ?? 0],
    good: runOf(r, def.bpm, 'piece').good,
    named: !!m && stepsOf(score, misreading).some((s) => s.beats === m.beats && s.held < s.beats === (m.written === 'rest') && s.takes !== s.beats && s.takes > s.beats === m.long),
  };
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a');

export function summarizeTakes(results: { task: TakeTask; result: TakeResult }[]): string {
  const lines: string[] = [];
  for (const kind of ['faultless', 'learner'] as const) {
    for (const c of CONDITIONS) {
      const rs = results.filter((r) => r.task.kind === kind && r.task.condition === c.name).map((r) => r.result);
      const sum = (played: keyof TakeResult['notes'], ...read: Verdict[]) => rs.reduce((a, r) => a + read.reduce((b, v) => b + r.notes[played][v], 0), 0);
      const all = ['right', 'unsure', 'missed', 'wrong'] as const;
      const right = sum('right', ...all);
      lines.push(`${kind}, ${c.name}: right notes read as right ${pct(sum('right', 'right'), right)}, unsure ${pct(sum('right', 'unsure'), right)}, missed or wrong ${pct(sum('right', 'missed', 'wrong'), right)}`);
      if (kind === 'faultless') {
        const worst = rs.map((r) => r.accuracy).sort((a, b) => a - b);
        lines.push(`  accuracy of a faultless take: least ${pct(worst[0], 1)}, a twentieth are under ${pct(worst[Math.floor(rs.length / 20)], 1)}; extra notes ${rs.reduce((a, r) => a + r.extra, 0)}, stops ${rs.reduce((a, r) => a + r.stops[0], 0)}, goings back ${rs.reduce((a, r) => a + r.restarts[0], 0)}`);
      } else {
        const both = (k: 'stops' | 'restarts') => `${rs.reduce((a, r) => a + r[k][0], 0)} of ${rs.reduce((a, r) => a + r[k][1], 0)}`;
        lines.push(`  slips passed as right: left out ${pct(sum('missed', 'right'), sum('missed', ...all))}, wrong key ${pct(sum('wrong', 'right'), sum('wrong', ...all))}; wrong keys named ${pct(sum('wrong', 'wrong'), sum('wrong', ...all))}; stops ${both('stops')}, goings back ${both('restarts')}`);
      }
    }
  }
  for (const kind of ['faultless', 'flat'] as const) {
    const rs = results.filter((r) => r.task.kind === kind).map((r) => r.result.touch);
    const tally = (k: keyof TouchResult) => {
      const [right, total] = rs.reduce(([a, b], t) => [a + (t[k]?.right ?? 0), b + (t[k]?.total ?? 0)], [0, 0]);
      return `${k} ${pct(right, total)} of ${total}`;
    };
    lines.push(`marks ${kind === 'flat' ? 'ignored' : 'played'}, read as played: ${(['dynamics', 'accents', 'staccato', 'legato'] as const).map(tally).join(', ')}`);
  }
  const of = (kind: TakeTask['kind'], misreading?: string) => results.filter((r) => r.task.kind === kind && r.task.misreading === misreading).map((r) => r.result);
  const count = (rs: TakeResult[], is: (r: TakeResult) => boolean) => `${rs.filter(is).length} of ${rs.length}`;
  const inTime = (rs: TakeResult[]) => pct(rs.reduce((a, r) => a + r.inTime[0], 0), rs.reduce((a, r) => a + r.inTime[1], 0));
  lines.push(`rhythm read as in time: faultless ${inTime(of('faultless'))}, learner ${inTime(of('learner'))}, uneven ${inTime(of('uneven'))}`);
  lines.push(`good runs: faultless ${count(of('faultless'), (r) => r.good)}, uneven ${count(of('uneven'), (r) => r.good)}`);
  for (const m of Object.keys(MISREADINGS)) lines.push(`${m}: good runs ${count(of('misread', m), (r) => r.good)}, the length named ${count(of('misread', m), (r) => r.named)}`);
  return lines.join('\n');
}
