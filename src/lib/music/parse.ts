import type { Hand, Measure, Score, ScoreNote, ScoreRest, SongDef } from './score';
import { HIGHEST_KEY, LOWEST_KEY, parsePitch, spellingToMidi } from './theory';

const EPS = 1e-6;

const DURATIONS: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };

const PITCH = '[A-G](?:##|bb|#|b|n)?-?\\d';
const TOKEN_RE = new RegExp(`^(${PITCH}(?:\\+${PITCH})*|r)([whqest])?(\\.)?(?:@([1-5]+))?(~)?$`);

const BAR_TOKENS = new Set(['|', '||', '|]']);

interface VoiceResult {
  notes: Omit<ScoreNote, 'id'>[];
  rests: ScoreRest[];
  length: number;
  errors: string[];
}

function fmt(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

export function parseVoice(text: string, hand: Hand, voice: number, measureBeats: number, pickup = 0): VoiceResult {
  const label = `${hand === 'R' ? 'Right' : 'Left'} hand${voice > 0 ? ` voice ${voice + 1}` : ''}`;
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const notes: Omit<ScoreNote, 'id'>[] = [];
  const rests: ScoreRest[] = [];
  const errors: string[] = [];

  let lastMusic = -1;
  tokens.forEach((t, i) => {
    if (!BAR_TOKENS.has(t)) lastMusic = i;
  });

  let pos = 0;
  let lastDur = 1;
  let barStart = 0;
  let barNumber = pickup > 0 ? 0 : 1;
  let ties = new Map<number, Omit<ScoreNote, 'id'>>();

  const checkBar = (isLast: boolean) => {
    const len = pos - barStart;
    const expected = barNumber === 0 && pickup > 0 ? pickup : measureBeats;
    const shortFinal = isLast && pickup > 0 && Math.abs(len - (measureBeats - pickup)) < EPS;
    if (Math.abs(len - expected) > EPS && !shortFinal) {
      errors.push(`${label}, bar ${barNumber}: ${fmt(len)} beats, expected ${fmt(expected)}`);
    }
    barStart = pos;
    barNumber++;
  };

  tokens.forEach((tok, i) => {
    if (BAR_TOKENS.has(tok)) {
      if (pos - barStart > EPS || i <= lastMusic) checkBar(i > lastMusic);
      return;
    }
    const m = TOKEN_RE.exec(tok);
    if (!m) {
      errors.push(`${label}: cannot read "${tok}"`);
      return;
    }
    const [, pitchPart, durLetter, dot, fingerPart, tie] = m;
    if (dot && !durLetter) {
      errors.push(`${label}: "${tok}" has a dot but no duration letter`);
      return;
    }
    const dur = durLetter ? DURATIONS[durLetter] * (dot ? 1.5 : 1) : lastDur;
    lastDur = dur;

    if (pitchPart === 'r') {
      rests.push({ start: pos, dur, hand, voice });
      ties = new Map();
      pos += dur;
      return;
    }

    const pitches = pitchPart.split('+');
    const fingers = fingerPart ? fingerPart.split('').map(Number) : [];
    if (fingers.length > 0 && fingers.length !== pitches.length) {
      errors.push(`${label}: "${tok}" has ${fingers.length} fingers for ${pitches.length} notes`);
    }
    const nextTies = new Map<number, Omit<ScoreNote, 'id'>>();
    pitches.forEach((p, k) => {
      const spelling = parsePitch(p);
      if (!spelling) {
        errors.push(`${label}: bad pitch "${p}"`);
        return;
      }
      const midi = spellingToMidi(spelling);
      if (midi < LOWEST_KEY || midi > HIGHEST_KEY) {
        errors.push(`${label}: ${p} is outside the piano range`);
        return;
      }
      const held = ties.get(midi);
      if (held && Math.abs(held.start + held.dur - pos) < EPS) {
        held.dur += dur;
        if (tie) nextTies.set(midi, held);
        return;
      }
      const note: Omit<ScoreNote, 'id'> = { midi, spelling, start: pos, dur, hand, voice };
      const finger = fingers[k];
      if (finger) note.finger = finger;
      notes.push(note);
      if (tie) nextTies.set(midi, note);
    });
    ties = nextTies;
    pos += dur;
  });

  if (pos - barStart > EPS) checkBar(true);

  return { notes, rests, length: pos, errors };
}

/** The written value of each note, chord and rest in one voice, in beats, before ties join notes. */
export function writtenValues(text: string): { dur: number; rest: boolean; tie: boolean }[] {
  const out: { dur: number; rest: boolean; tie: boolean }[] = [];
  let lastDur = 1;
  for (const tok of text.trim().split(/\s+/)) {
    const m = TOKEN_RE.exec(tok);
    if (!m) continue;
    const [, pitchPart, durLetter, dot, , tie] = m;
    const dur = durLetter ? DURATIONS[durLetter] * (dot ? 1.5 : 1) : lastDur;
    lastDur = dur;
    out.push({ dur, rest: pitchPart === 'r', tie: Boolean(tie) });
  }
  return out;
}

export interface BuildResult {
  score: Score;
  errors: string[];
  warnings: string[];
}

function asList(v: string | string[] | undefined): string[] {
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

export function buildScore(def: SongDef): BuildResult {
  const [num, den] = def.time;
  const measureBeats = (num * 4) / den;
  const pickup = def.pickup ?? 0;
  const errors: string[] = [];
  const warnings: string[] = [];

  const results: VoiceResult[] = [];
  const voices: Record<Hand, number> = { R: 0, L: 0 };
  (['R', 'L'] as Hand[]).forEach((hand) => {
    const parts = asList(hand === 'R' ? def.rh : def.lh);
    voices[hand] = parts.length;
    parts.forEach((text, v) => {
      const r = parseVoice(text, hand, v, measureBeats, pickup);
      errors.push(...r.errors);
      results.push(r);
    });
  });

  const length = Math.max(0, ...results.map((r) => r.length));
  results.forEach((r, i) => {
    if (Math.abs(r.length - length) > EPS) {
      warnings.push(`Voice ${i + 1} is ${fmt(r.length)} beats long, the piece is ${fmt(length)}`);
    }
  });

  const raw = results.flatMap((r) => r.notes);
  raw.sort((a, b) => a.start - b.start || a.midi - b.midi);
  const notes: ScoreNote[] = raw.map((n, id) => ({ ...n, id }));
  const rests = results.flatMap((r) => r.rests).sort((a, b) => a.start - b.start);

  const measures: Measure[] = [];
  let start = 0;
  let number = 1;
  if (pickup > 0 && length > 0) {
    measures.push({ index: 0, number: 0, start: 0, length: Math.min(pickup, length) });
    start = pickup;
  }
  while (start < length - EPS) {
    const len = Math.min(measureBeats, length - start);
    measures.push({ index: measures.length, number, start, length: len });
    start += len;
    number++;
  }

  const hands = (['R', 'L'] as Hand[]).filter((h) => notes.some((n) => n.hand === h));
  const pitches = notes.map((n) => n.midi);
  const range: [number, number] = pitches.length ? [Math.min(...pitches), Math.max(...pitches)] : [60, 72];

  return {
    score: {
      notes,
      rests,
      measures,
      time: [num, den],
      keyFifths: def.key ?? 0,
      bpm: def.bpm,
      pickup,
      measureBeats,
      length,
      hands,
      voices,
      range,
    },
    errors,
    warnings,
  };
}

const cache = new Map<string, Score>();

/** Builds and caches a score. Throws if the notation has errors. */
export function scoreOf(def: SongDef): Score {
  const hit = cache.get(def.id);
  if (hit) return hit;
  const { score, errors } = buildScore(def);
  if (errors.length) throw new Error(`${def.title}: ${errors.join('; ')}`);
  cache.set(def.id, score);
  return score;
}

/** Index of the measure containing `beat` (clamped to the score). */
export function measureAt(score: Score, beat: number): number {
  const ms = score.measures;
  if (ms.length === 0) return 0;
  let lo = 0;
  let hi = ms.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ms[mid].start <= beat + EPS) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
