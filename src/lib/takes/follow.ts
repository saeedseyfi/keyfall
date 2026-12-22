// Matches the attacks in a recording to the chords of the score, in order. It allows for
// what learners do: other tempos, stops, going back a few notes, notes left out and notes
// played wrong. The cheapest way through all of it is found by dynamic programming.
import { related } from '../input/comb';
import type { Score, ScoreNote } from '../music/score';
import { LO, type Attack } from './hear';

/** The notes struck together at one beat. */
export interface Chord {
  beat: number;
  notes: ScoreNote[];
}

export function chordsOf(score: Score, hand: 'both' | 'R' | 'L' = 'both'): Chord[] {
  const out: Chord[] = [];
  for (const n of score.notes) {
    if (hand !== 'both' && n.hand !== hand) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.beat - n.start) < 1e-6) last.notes.push(n);
    else out.push({ beat: n.start, notes: [n] });
  }
  return out;
}

/** An attack and the keys found in it. */
export interface Struck extends Pick<Attack, 'at' | 'strength' | 'keys'> {
  found: { midi: number; share: number }[];
}

export interface Match {
  chord: number;
  attack: number;
}

export interface Path {
  /** In the order played: a chord comes up again after the player goes back. */
  matches: Match[];
  /** Seconds a beat took, typically. */
  spb: number;
  cost: number;
}

const SKIP_CHORD = 0.75;
/** Players stop before they go back: going back without a pause, this many times the step that was due, costs more. */
const GO_BACK = { cost: 0.75, pause: 1.3, atOnce: 0.4 };
/** What a step costs that takes up to about twice as long or half as long as expected, as when a rhythm is misread, and at most, for a stop or a leap ahead. */
const SLOW = { misread: 0.5, most: 0.9 };
const FAST = { misread: 0.8, most: 1.6 };
/** How far out a misread rhythm goes, in doublings. */
const DOUBLE = 1.1;
/** How many chords and attacks can be left out between two matches. */
const CHORDS_BACK = 5;
const ATTACKS_BACK = 10;

/** How little an attack looks like a chord: 0 for all of its keys and no others, 1 for none. */
export function unlike(chord: Chord, a: Struck): number {
  let hit = 0;
  for (const n of chord.notes) hit += Math.min(1, (a.keys[n.midi - LO] ?? 0) / 0.35);
  hit /= chord.notes.length;
  let all = 0;
  let foreign = 0;
  for (const f of a.found) {
    all += f.share;
    if (!chord.notes.some((n) => n.midi === f.midi || related(f.midi, n.midi) || related(n.midi, f.midi))) foreign += f.share;
  }
  return 1 - hit * (1 - (all > 0 ? (0.6 * foreign) / all : 0));
}

function paceCost(ratio: number): number {
  const off = Math.log2(Math.max(0.05, ratio));
  const { misread, most } = off > 0 ? SLOW : FAST;
  return Math.min(1.5 * off * off, misread + 0.8 * Math.max(0, Math.abs(off) - DOUBLE), most);
}

function route(chords: Chord[], attacks: readonly Struck[], cost: Float32Array, spb: number): Path {
  const M = chords.length;
  const N = attacks.length;
  const total = new Float64Array(M * N).fill(Infinity);
  const from = new Int32Array(M * N).fill(-1);
  const extra = attacks.map((a) => 0.08 + 0.5 * Math.min(1, a.strength));
  const upTo = [0];
  for (const e of extra) upTo.push(upTo[upTo.length - 1] + e);
  /** Cheapest way to have reached each attack with chord i or a later one, for going back. */
  const later = new Float64Array(M * N).fill(Infinity);
  const laterAt = new Int32Array(M * N).fill(-1);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < M; i++) {
      let best = SKIP_CHORD * i + 0.3 * upTo[j];
      let prev = -1;
      for (let jj = Math.max(0, j - ATTACKS_BACK); jj < j; jj++) {
        const dt = attacks[j].at - attacks[jj].at;
        const between = upTo[j] - upTo[jj + 1];
        for (let ii = Math.max(0, i - CHORDS_BACK); ii < i; ii++) {
          const t = total[ii * N + jj] + between + SKIP_CHORD * (i - ii - 1);
          if (t >= best) continue;
          const c = t + paceCost(dt / ((chords[i].beat - chords[ii].beat) * spb));
          if (c < best) {
            best = c;
            prev = ii * N + jj;
          }
        }
        const last = laterAt[i * N + jj];
        if (last < 0 || dt <= 0.15) continue;
        const left = Math.floor(last / N);
        const due = left + 1 < M ? (chords[left + 1].beat - chords[left].beat) * spb : spb;
        const back = later[i * N + jj] + between + GO_BACK.cost + (dt < GO_BACK.pause * due ? GO_BACK.atOnce : 0);
        if (back < best) {
          best = back;
          prev = last;
        }
      }
      total[i * N + j] = best + cost[i * N + j];
      from[i * N + j] = prev;
    }
    for (let i = M - 1; i >= 0; i--) {
      const here = total[i * N + j];
      const next = i + 1 < M ? later[(i + 1) * N + j] : Infinity;
      later[i * N + j] = Math.min(here, next);
      laterAt[i * N + j] = here <= next ? i * N + j : laterAt[(i + 1) * N + j];
    }
  }
  let end = -1;
  let least = Infinity;
  for (let i = 0; i < M; i++) {
    for (let j = 0; j < N; j++) {
      const c = total[i * N + j] + SKIP_CHORD * (M - 1 - i) + 0.6 * (upTo[N] - upTo[j + 1]);
      if (c < least) {
        least = c;
        end = i * N + j;
      }
    }
  }
  const matches: Match[] = [];
  for (let s = end; s >= 0; s = from[s]) matches.push({ chord: Math.floor(s / N), attack: s % N });
  matches.reverse();
  return { matches, spb, cost: least };
}

/** Typical seconds a beat between matched neighbours, leaving out going back. */
export function pace(chords: Chord[], attacks: readonly { at: number }[], matches: Match[]): number | null {
  const rates: number[] = [];
  for (let k = 1; k < matches.length; k++) {
    const beats = chords[matches[k].chord].beat - chords[matches[k - 1].chord].beat;
    if (beats > 0) rates.push((attacks[matches[k].attack].at - attacks[matches[k - 1].attack].at) / beats);
  }
  if (!rates.length) return null;
  rates.sort((a, b) => a - b);
  return rates[Math.floor(rates.length / 2)];
}

/** Follows the player through the score. `spb` is the written tempo, in seconds a beat. */
export function follow(chords: Chord[], attacks: readonly Struck[], spb: number): Path {
  if (!chords.length || !attacks.length) return { matches: [], spb, cost: Infinity };
  const N = attacks.length;
  const cost = new Float32Array(chords.length * N);
  chords.forEach((c, i) => attacks.forEach((a, j) => (cost[i * N + j] = unlike(c, a))));
  let best: Path | null = null;
  for (const scale of [1, 1.4, 2, 0.75]) {
    const p = route(chords, attacks, cost, spb * scale);
    if (!best || p.cost < best.cost) best = p;
  }
  const typical = pace(chords, attacks, best!.matches);
  const again = typical ? route(chords, attacks, cost, typical) : best!;
  return again.cost < best!.cost ? again : best!;
}
