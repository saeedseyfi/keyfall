import { DYNAMIC_LEVEL, type Dynamic, type Hand, type Mark, type Measure, type Score, type ScoreNote, type ScoreRest, type SongDef } from './score';
import { HIGHEST_KEY, LOWEST_KEY, parsePitch, spellingToMidi } from './theory';

const EPS = 1e-6;

const DURATIONS: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };

const PITCH = '[A-G](?:##|bb|#|b|n)?-?\\d';
const TOKEN_RE = new RegExp(`^(${PITCH}(?:\\+${PITCH})*|r)([whqest])?(\\.)?(?:@([1-5]+))?([>']*)(~)?$`);
const DYNAMICS = new Set<string>(['pp', 'p', 'mp', 'mf', 'f', 'ff']);
/** Levels a hairpin without a closing dynamic moves by. */
const LEVELS: Dynamic[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];

const BAR_TOKENS = new Set(['|', '||', '|]']);

interface VoiceResult {
  notes: Omit<ScoreNote, 'id'>[];
  rests: ScoreRest[];
  marks: Mark[];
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
  const marks: Mark[] = [];
  let level: Dynamic | null = null;
  let hairpin: { from: number; kind: 'cresc' | 'dim'; level: Dynamic | null } | null = null;
  const hairpins: { from: number; to: number; start: Dynamic | null; end: Dynamic | null; kind: 'cresc' | 'dim' }[] = [];
  const levels: { at: number; level: Dynamic }[] = [];
  let slurFrom: number | null = null;
  const closeHairpin = (end: Dynamic | null) => {
    if (!hairpin) return;
    marks.push({ t: 'hairpin', hand, voice, from: hairpin.from, to: pos, kind: hairpin.kind });
    hairpins.push({ from: hairpin.from, to: pos, start: hairpin.level, end, kind: hairpin.kind });
    hairpin = null;
  };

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
    if (tok.startsWith('!')) {
      const mark = tok.slice(1);
      if (DYNAMICS.has(mark)) {
        closeHairpin(mark as Dynamic);
        level = mark as Dynamic;
        levels.push({ at: pos, level });
        marks.push({ t: 'dyn', hand, voice, at: pos, text: level });
      } else if (mark === '<' || mark === '>') {
        closeHairpin(null);
        hairpin = { from: pos, kind: mark === '<' ? 'cresc' : 'dim', level };
      } else if (mark === '/') {
        closeHairpin(null);
      } else {
        errors.push(`${label}: cannot read "${tok}"`);
      }
      return;
    }
    let body = tok;
    const slurOpen = body.startsWith('(');
    if (slurOpen) body = body.slice(1);
    const slurClose = body.endsWith(')');
    if (slurClose) body = body.slice(0, -1);
    const m = TOKEN_RE.exec(body);
    if (!m) {
      errors.push(`${label}: cannot read "${tok}"`);
      return;
    }
    const [, pitchPart, durLetter, dot, fingerPart, artic, tie] = m;
    if (slurOpen) {
      if (slurFrom !== null) errors.push(`${label}: a slur opens at "${tok}" inside another`);
      slurFrom = pos;
    }
    if (slurClose) {
      if (slurFrom === null) errors.push(`${label}: a slur closes at "${tok}" without opening`);
      else marks.push({ t: 'slur', hand, voice, from: slurFrom, to: pos });
      slurFrom = null;
    }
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
      if (artic.includes("'")) note.staccato = true;
      if (artic.includes('>')) note.accent = true;
      notes.push(note);
      if (tie) nextTies.set(midi, note);
    });
    ties = nextTies;
    pos += dur;
  });

  if (pos - barStart > EPS) checkBar(true);
  closeHairpin(null);
  if (slurFrom !== null) errors.push(`${label}: a slur opens and never closes`);

  // Loudness: the dynamic in force, moving through a hairpin to the dynamic that ends it, or a level beyond.
  if (levels.length) {
    const levelAt = (at: number): Dynamic | null => {
      let found: Dynamic | null = null;
      for (const l of levels) if (l.at <= at + EPS) found = l.level;
      return found;
    };
    for (const n of notes) {
      const dyn = levelAt(n.start);
      if (!dyn) continue;
      n.dyn = dyn;
      n.loud = DYNAMIC_LEVEL[dyn];
      const h = hairpins.find((hp) => n.start >= hp.from - EPS && n.start < hp.to - EPS);
      if (h && h.to > h.from) {
        const from = h.start ?? dyn;
        const step = h.kind === 'dim' ? -1 : 1;
        const to = h.end ?? LEVELS[Math.max(0, Math.min(LEVELS.length - 1, LEVELS.indexOf(from) + step))];
        n.loud = DYNAMIC_LEVEL[from] + ((DYNAMIC_LEVEL[to] - DYNAMIC_LEVEL[from]) * (n.start - h.from)) / (h.to - h.from);
      }
    }
  }

  return { notes, rests, marks, length: pos, errors };
}

/** The written value of each note, chord and rest in one voice, in beats, before ties join notes. */
export function writtenValues(text: string): { dur: number; rest: boolean; tie: boolean }[] {
  const out: { dur: number; rest: boolean; tie: boolean }[] = [];
  let lastDur = 1;
  for (const tok of text.trim().split(/\s+/)) {
    const m = TOKEN_RE.exec(tok.replace(/^\(|\)$/g, ''));
    if (!m) continue;
    const [, pitchPart, durLetter, dot, , , tie] = m;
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
  // Each note under a hairpin or a slur knows which.
  const marks = results.flatMap((r) => r.marks);
  marks.forEach((mk, k) => {
    if (mk.t === 'dyn') return;
    for (const n of notes) {
      if (n.hand !== mk.hand || n.voice !== mk.voice) continue;
      if (mk.t === 'hairpin' && n.start >= mk.from - EPS && n.start < mk.to - EPS) n.hairpin = k;
      if (mk.t === 'slur' && n.start >= mk.from - EPS && n.start <= mk.to + EPS) n.slur = k;
    }
  });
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
      marks,
    },
    errors,
    warnings,
  };
}

const cache = new Map<string, { def: SongDef; score: Score }>();

/** Whether two songs are written the same: generated ones can share an id. */
const same = (a: SongDef, b: SongDef) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Builds and caches a score. Throws if the notation has errors. */
export function scoreOf(def: SongDef): Score {
  const hit = cache.get(def.id);
  if (hit && same(hit.def, def)) return hit.score;
  const { score, errors } = buildScore(def);
  if (errors.length) throw new Error(`${def.title}: ${errors.join('; ')}`);
  cache.set(def.id, { def, score });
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
