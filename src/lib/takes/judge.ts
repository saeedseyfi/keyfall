// Reads a take against the score: which notes were right, missed or played wrong, whether they
// came in time, how the tempo held, where the player stopped or went back, and how loud each
// chord came out.
import { related } from '../input/comb';
import type { Score } from '../music/score';
import { judgeTouch, type Touch, type TouchResult } from '../practice/touch';
import { chordsOf, follow, pace, unlike, type Chord, type Match, type Struck } from './follow';
import type { Found } from './hear';
import { beatOf, judgeRhythm, type Rhythm, type Step } from './rhythm';

/** What a take is read from: a recording (`Ear`) or the keys of a MIDI keyboard. */
export interface Source {
  attacks: readonly (Struck & { db: number })[];
  /** The keys struck in an attack; expected ones are looked for harder. */
  keysIn(attack: number, expected: ReadonlySet<number>): Found[];
  /** Whether an attack added a tone at a key's own pitch, or other keys hide it. */
  toneIn?(attack: number, midi: number, others: readonly number[]): Tone;
  /** Looks between the attacks for a chord expected at a time: the keys found there, if any. */
  lookFor?(at: number, expected: ReadonlySet<number>): { at: number; db: number; found: Found[]; keys: Float32Array } | null;
  /** How loud a stretch was, in dB, from one time to another. */
  level(from: number, to: number): number;
  /** The key press itself, when the keyboard reported it: how hard it was, from 0 to 1, and when it ended in ms. */
  struck?(attack: number, midi: number): { velocity: number; at: number; end: number } | null;
}

/** `unsure` is a note the recording can't tell apart from another struck with it, such as its octave. */
export type Verdict = 'right' | 'unsure' | 'missed' | 'wrong';

export interface HeardNote {
  id: number;
  verdict: Verdict;
  /** Seconds into the take of its chord, when the chord was heard. */
  at?: number;
  /** For a wrong note, the key played in its place. */
  played?: number;
}

export interface ChordTime {
  beat: number;
  at: number;
  db: number;
}

export interface Reading {
  /** One for each note of the hands played, in score order. */
  notes: HeardNote[];
  /** Keys struck that belong nowhere in the score, by the beat they came at and the seconds into the take. */
  extra: { midi: number; beat: number; at?: number }[];
  /** Chords as they were played, in time order, those repeated included. */
  chords: ChordTime[];
  /** Right notes over right, missed, wrong and half the extra ones; unsure notes are left out. */
  accuracy: number;
  /** Quarter notes a minute, typically; null for a single chord. */
  bpm: number | null;
  stops: { beat: number; seconds: number }[];
  /** Where the player went back: from one beat to an earlier one. */
  restarts: { from: number; to: number }[];
  /** How the marked dynamics and articulation came out. */
  touch: TouchResult;
  /** Whether the notes came in time with one another; left out when there are too few, and of takes from before this was judged. */
  rhythm?: Rhythm;
}

/** Right notes over those judged. Keys that belong nowhere count half; where every note is unsure, nothing speaks against it. */
function accuracyOf(notes: readonly HeardNote[], extra: number): number {
  const count = (v: Verdict) => notes.filter((n) => n.verdict === v).length;
  const right = count('right');
  const judged = right + count('missed') + count('wrong') + 0.5 * extra;
  return judged > 0 ? right / judged : count('unsure') ? 1 : 0;
}

/**
 * A reading of a take the player spoke over, saying the names or counting: keys that belong
 * nowhere may be the voice's, so they are left out. A wrong key still shows as the note it missed.
 * The voice also covers how loud the notes were and when they ended, so their touch is left out too.
 */
export const spokenOver = (r: Reading): Reading => ({ ...r, extra: [], accuracy: accuracyOf(r.notes, 0), touch: {} });

/** Least share of the attack's strongest key for an expected key to be there. */
const THERE = 0.1;
/** Least raw score of a key that shares its partials with others for it to be left open. */
const MAYBE = 0.15;
/** A key that was not expected is a wrong note only when it is this clear. */
const CLEAR = { share: 0.6, fundamental: 0.3, kept: 0.55 };

type Tone = 'there' | 'absent' | 'hidden';

interface Placed {
  chord: number;
  at: number;
  db: number;
  attacks: number[];
  /** Best share found for each of the chord's keys, its raw score, and whether its own tone was heard. */
  shares: Map<number, number>;
  raws: Map<number, number>;
  tones: Map<number, Tone>;
  others: Found[];
}

const LOWEST = 36;

/** Velocity a decibel stands for: ten of MIDI's 127 steps are about 3 dB (measured on real performances). */
const PER_DB = 0.026;
/** A string left ringing fades slowly; one whose key is up drops this much every twentieth of a second. */
const DAMPED_DB = 5;

function place(source: Source, chords: Chord[], matches: Match[], k: number): Placed {
  const { chord, attack } = matches[k];
  const { attacks } = source;
  const at = attacks[attack].at;
  const before = k > 0 ? attacks[matches[k - 1].attack].at : -Infinity;
  const after = k + 1 < matches.length ? attacks[matches[k + 1].attack].at : Infinity;
  const expected = new Set(chords[chord].notes.map((n) => n.midi));
  const p: Placed = { chord, at, db: attacks[attack].db, attacks: [], shares: new Map(), raws: new Map(), tones: new Map(), others: [] };
  // Hands seldom land exactly together, so a chord can show as two attacks.
  for (let j = 0; j < attacks.length; j++) {
    const t = attacks[j].at;
    if (j !== attack && (Math.abs(t - at) > 0.13 || t - before < 0.55 * (at - before) || after - t < 0.55 * (after - at))) continue;
    p.attacks.push(j);
    const found = source.keysIn(j, expected);
    for (const midi of expected) {
      p.raws.set(midi, Math.max(p.raws.get(midi) ?? 0, attacks[j].keys[midi - LOWEST] ?? 0));
      const f = found.find((x) => x.midi === midi);
      if (f) p.shares.set(midi, Math.max(p.shares.get(midi) ?? 0, f.share));
      // A strange key next to it, struck instead, spreads into its pitch.
      const strange = found.filter((x) => !expected.has(x.midi) && x.share >= 0.5).map((x) => x.midi);
      if (!source.toneIn || strange.some((m) => Math.abs(m - midi) <= 3)) continue;
      const tone = source.toneIn(j, midi, [...expected, ...strange].filter((m) => m !== midi));
      if (p.tones.get(midi) !== 'there') p.tones.set(midi, tone);
    }
    if (j === attack) p.others = found.filter((f) => !expected.has(f.midi));
  }
  return p;
}

/** Whether a key found where it was not expected was surely struck. */
function clearly(source: Source, f: Found, expected: Iterable<number>): boolean {
  if (source.struck) return true;
  if (f.share < CLEAR.share || f.fundamental < CLEAR.fundamental || f.kept < CLEAR.kept) return false;
  for (const e of expected) if (related(f.midi, e) || related(e, f.midi)) return false;
  return true;
}

export function read(source: Source, score: Score, bpm: number, hand: 'both' | 'R' | 'L' = 'both'): Reading {
  const chords = chordsOf(score, hand);
  const { matches } = follow(chords, source.attacks, 60 / bpm);
  const typical = pace(chords, source.attacks, matches) ?? 60 / bpm;
  const placed = matches.map((_, k) => place(source, chords, matches, k));

  // Chords whose attack went unnoticed: look for them where they should be.
  if (source.lookFor) {
    for (let k = placed.length - 1; k > 0; k--) {
      const a = placed[k - 1];
      const b = placed[k];
      if (b.chord <= a.chord + 1) continue;
      const rate = (b.at - a.at) / (chords[b.chord].beat - chords[a.chord].beat);
      const filled: Placed[] = [];
      for (let c = a.chord + 1; c < b.chord; c++) {
        const expected = new Set(chords[c].notes.map((n) => n.midi));
        const hit = source.lookFor(a.at + rate * (chords[c].beat - chords[a.chord].beat), expected);
        if (!hit || unlike(chords[c], { at: hit.at, strength: 1, keys: hit.keys, found: hit.found }) > 0.6) continue;
        filled.push({
          chord: c,
          at: hit.at,
          db: hit.db,
          attacks: [],
          shares: new Map(hit.found.filter((f) => expected.has(f.midi)).map((f) => [f.midi, f.share])),
          raws: new Map([...expected].map((m) => [m, hit.keys[m - LOWEST] ?? 0])),
          tones: new Map(),
          others: [],
        });
      }
      placed.splice(k, 0, ...filled);
    }
  }

  // Each note by its best try: a slip put right by going back is a restart, not a wrong note.
  const rank: Record<Verdict, number> = { right: 3, unsure: 2, wrong: 1, missed: 0 };
  const best = new Map<number, HeardNote>();
  const wrongAt = new Set<number>();
  for (const p of placed) {
    const { notes } = chords[p.chord];
    const midis = notes.map((n) => n.midi);
    const strangers = p.others.filter((f) => clearly(source, f, midis)).map((f) => f.midi);
    for (const n of notes) {
      const share = p.shares.get(n.midi) ?? 0;
      let verdict: Verdict = 'missed';
      let played: number | undefined;
      if (share >= THERE || p.tones.get(n.midi) === 'there') verdict = 'right';
      else if ((p.raws.get(n.midi) ?? 0) >= MAYBE && midis.some((m) => m !== n.midi && (related(n.midi, m) || related(m, n.midi)))) verdict = 'unsure';
      else if (p.tones.get(n.midi) === 'hidden') verdict = 'unsure';
      else {
        // The nearest strange key stands in for it.
        const near = strangers.filter((m) => Math.abs(m - n.midi) <= 7).sort((a, b) => Math.abs(a - n.midi) - Math.abs(b - n.midi))[0];
        if (near !== undefined) {
          verdict = 'wrong';
          played = near;
          strangers.splice(strangers.indexOf(near), 1);
        }
      }
      const old = best.get(n.id);
      if (!old || rank[verdict] > rank[old.verdict]) best.set(n.id, { id: n.id, verdict, at: p.at, ...(played !== undefined ? { played } : {}) });
    }
    if (strangers.length) wrongAt.add(p.chord);
  }
  const notes: HeardNote[] = [];
  for (const c of chords) for (const n of c.notes) notes.push(best.get(n.id) ?? { id: n.id, verdict: 'missed' });
  notes.sort((a, b) => a.id - b.id);

  // Attacks between the chords that are clearly keys of no chord near them.
  const extra: Reading['extra'] = [];
  const used = new Set(placed.flatMap((p) => p.attacks));
  const first = placed[0]?.at ?? 0;
  const last = placed[placed.length - 1]?.at ?? 0;
  source.attacks.forEach((a, j) => {
    if (used.has(j) || a.at < first || a.at > last || a.strength < 0.3) return;
    const next = placed.findIndex((p) => p.at > a.at);
    const near = placed.slice(Math.max(0, next - 2), next + 2).flatMap((p) => chords[p.chord].notes.map((n) => n.midi));
    for (const f of source.keysIn(j, new Set())) {
      if (clearly(source, f, near) && !near.includes(f.midi)) extra.push({ midi: f.midi, beat: chords[placed[Math.max(0, next - 1)].chord].beat, at: a.at });
    }
  });

  const stops: Reading['stops'] = [];
  const restarts: Reading['restarts'] = [];
  for (let k = 1; k < placed.length; k++) {
    const from = chords[placed[k - 1].chord].beat;
    const to = chords[placed[k].chord].beat;
    const gap = placed[k].at - placed[k - 1].at;
    if (to <= from) restarts.push({ from, to });
    else {
      const over = gap - (to - from) * typical;
      if (over > 0.8 * typical + 0.35) stops.push({ beat: to, seconds: over });
    }
  }
  // The rhythm, by the chords whose attack was heard: the time of one looked for afterwards is a guess.
  const steps: Step[] = [];
  const struck = placed.filter((p) => p.attacks.length > 0);
  for (let k = 1; k < struck.length; k++) {
    const [a, b] = [struck[k - 1], struck[k]];
    const { beat: from, notes: begun } = chords[a.chord];
    const to = chords[b.chord].beat;
    if (to <= from || stops.some((s) => s.beat > from && s.beat <= to)) continue;
    const ends = begun.map((n) => n.start + n.dur - to);
    const written = b.chord !== a.chord + 1 ? null : ends.some((e) => Math.abs(e) < 1e-6) ? 'note' : ends.every((e) => e < 0) ? 'rest' : null;
    steps.push({ from, to, seconds: b.at - a.at, written });
  }
  const beat = beatOf(steps, 60 / bpm);

  // Touch: from the keys themselves, or by ear from how loud each chord was and when it died away.
  const touch = new Map<number, Touch>();
  // Each key of a chord adds its share: two struck alike sound 3 dB louder than one.
  const heardIn = (p: Placed) => chords[p.chord].notes.filter((n) => best.get(n.id)!.verdict !== 'missed').length;
  const levels = placed.map((p) => p.db - 10 * Math.log10(Math.max(1, heardIn(p))));
  const middle = levels.slice().sort((a, b) => a - b)[Math.floor(levels.length / 2)];
  placed.forEach((p, k) => {
    if (source.struck) {
      for (const n of chords[p.chord].notes) {
        const press = p.attacks.map((j) => source.struck!(j, n.midi)).find((x) => x);
        if (press) touch.set(n.id, { velocity: press.velocity, down: press.at, up: press.end });
      }
      return;
    }
    const next = placed[k + 1]?.at ?? p.at + 2 * typical;
    let gone = next;
    for (let t = p.at + 0.06; t + 0.11 < next; t += 0.01) {
      const [now, soon, later] = [t, t + 0.05, t + 0.1].map((u) => source.level(u - 0.01, u + 0.01));
      if (now - soon > DAMPED_DB && soon - later > DAMPED_DB / 2) {
        gone = t;
        break;
      }
    }
    for (const n of chords[p.chord].notes) {
      const end = n.start + n.dur;
      // Another note sounding on past this one hides when it stops.
      const hidden = score.notes.some((m) => m !== n && m.start < end - 1e-6 && m.start + m.dur > end + 1e-6);
      const heard = best.get(n.id)!.verdict !== 'missed';
      if (heard) touch.set(n.id, { velocity: 0.6 + PER_DB * (levels[k] - middle), down: p.at * 1000, up: hidden ? null : gone * 1000 });
    }
  });
  return {
    notes,
    extra,
    chords: placed.map((p) => ({ beat: chords[p.chord].beat, at: p.at, db: p.db })),
    accuracy: accuracyOf(notes, extra.length),
    bpm: placed.length > 1 ? 60 / (beat ?? typical) : null,
    stops,
    restarts,
    touch: judgeTouch(score, touch, typical * 1000, !source.struck),
    ...(beat ? { rhythm: judgeRhythm(steps, beat, score.length - score.measureBeats) } : {}),
  };
}
