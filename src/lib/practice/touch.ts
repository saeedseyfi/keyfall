// Judges touch: whether the dynamics, hairpins and accents came out in how hard the keys went
// down, and whether staccato notes were short and slurred notes joined, from when each key
// went down and up. A MIDI keyboard gives these exactly; a recording (takes/judge.ts) gives
// them by ear.
import { DYNAMIC_LEVEL, type Score, type ScoreNote } from '../music/score';

/** How a credited note was played: velocity from 0 to 1, and clock times in ms of the key going down and up (null if that can't be told). */
export interface Touch {
  velocity: number;
  down: number;
  up?: number | null;
}

export interface Tally {
  right: number;
  total: number;
}

export interface TouchResult {
  dynamics?: Tally;
  staccato?: Tally;
  legato?: Tally;
  accents?: Tally;
}

/** Velocity a change of dynamic must move by, on a 0 to 1 scale (about 6 of MIDI's 127), and from a recording (about 3 dB). */
const STEP = 0.05;
const STEP_HEARD = 0.08;
/** How much louder an accent must be than the notes around it. */
const ACCENT = 0.07;
/** A slurred note may lift this long before the next one goes down and still sound joined. */
const JOIN_MS = 40;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function add(t: Tally | undefined, right: boolean): Tally {
  return { right: (t?.right ?? 0) + (right ? 1 : 0), total: (t?.total ?? 0) + 1 };
}

/** Whether the score has markings this can judge. */
export function hasTouchMarks(score: Score): boolean {
  return score.notes.some((n) => n.dyn || n.staccato || n.accent || n.slur !== undefined);
}

/** `relative` is for velocities worked out from a recording: only changes between them mean anything. */
export function judgeTouch(score: Score, touch: Map<number, Touch>, msPerBeat: number, relative = false): TouchResult {
  const out: TouchResult = {};
  const step = relative ? STEP_HEARD : STEP;
  const played = (n: ScoreNote) => touch.get(n.id);
  const byHand = (['R', 'L'] as const).map((h) => score.notes.filter((n) => n.hand === h && played(n)));

  for (const notes of byHand) {
    // Dynamics: each change between marked levels, outside hairpins, must move the velocity its way.
    const runs: { level: number; vel: number[] }[] = [];
    for (const n of notes) {
      if (!n.dyn || n.hairpin !== undefined) continue;
      const level = DYNAMIC_LEVEL[n.dyn];
      const last = runs[runs.length - 1];
      if (last && last.level === level) last.vel.push(played(n)!.velocity);
      else runs.push({ level, vel: [played(n)!.velocity] });
    }
    for (let i = 1; i < runs.length; i++) {
      const want = Math.sign(runs[i].level - runs[i - 1].level);
      const moved = mean(runs[i].vel) - mean(runs[i - 1].vel);
      out.dynamics = add(out.dynamics, Math.sign(moved) === want && Math.abs(moved) >= step);
    }
    // A piece at one level: quiet ones must be played quietly and loud ones loudly.
    if (runs.length === 1 && !relative) {
      const v = mean(runs[0].vel);
      if (runs[0].level <= DYNAMIC_LEVEL.p) out.dynamics = add(out.dynamics, v <= 0.5);
      else if (runs[0].level >= DYNAMIC_LEVEL.f) out.dynamics = add(out.dynamics, v >= 0.6);
    }
    // Hairpins: the second half louder (or quieter) than the first.
    const hairpins = new Map<number, ScoreNote[]>();
    for (const n of notes) if (n.hairpin !== undefined) hairpins.set(n.hairpin, [...(hairpins.get(n.hairpin) ?? []), n]);
    for (const [k, under] of hairpins) {
      const mark = score.marks[k];
      if (mark.t !== 'hairpin' || under.length < 2) continue;
      const half = Math.floor(under.length / 2);
      const moved = mean(under.slice(under.length - half).map((n) => played(n)!.velocity)) - mean(under.slice(0, half).map((n) => played(n)!.velocity));
      out.dynamics = add(out.dynamics, (mark.kind === 'cresc' ? moved : -moved) >= step * 0.8);
    }
    // Accents: louder than the unaccented notes within two beats.
    for (const n of notes) {
      if (!n.accent) continue;
      const around = notes.filter((m) => !m.accent && Math.abs(m.start - n.start) <= 2 && m.start !== n.start);
      if (!around.length) continue;
      out.accents = add(out.accents, played(n)!.velocity >= mean(around.map((m) => played(m)!.velocity)) + ACCENT);
    }
    // Staccato: let go well before the note's written end.
    for (const n of notes) {
      const t = played(n)!;
      if (!n.staccato || t.up === undefined || t.up === null) continue;
      out.staccato = add(out.staccato, t.up - t.down <= Math.max(150, 0.6 * n.dur * msPerBeat));
    }
    // Legato: under a slur, each key stays down until the next one goes down.
    const melody = notes.filter((n) => n.slur !== undefined && n.voice === 0);
    for (let i = 1; i < melody.length; i++) {
      const a = melody[i - 1];
      const b = melody[i];
      if (a.slur !== b.slur || a.start === b.start) continue;
      const up = played(a)!.up;
      if (up === null) continue;
      out.legato = add(out.legato, up === undefined || up >= played(b)!.down - JOIN_MS);
    }
  }
  return out;
}
