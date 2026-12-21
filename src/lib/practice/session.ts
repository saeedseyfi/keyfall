import type { Source } from '../input/hub';
import type { Score, ScoreNote } from '../music/score';
import { hasTouchMarks, judgeTouch, type Touch, type TouchResult } from './touch';

export type Mode = 'wait' | 'play' | 'listen';
export type HandChoice = 'R' | 'L' | 'both';

export const PENDING = 0;
export const HIT = 1;
export const MISSED = 2;
export const SKIPPED = 3;

export interface Loop {
  start: number;
  end: number;
}

/** What the screen shows besides the sheet: falling notes, the keys to play lit up, or nothing. */
export type Guide = 'notes' | 'lights' | 'sheet';

/** How much each guide helps. */
const HELP: Record<Guide, number> = { sheet: 0, lights: 1, notes: 2 };

/** Timing windows for play mode, in milliseconds either side of the note. */
export interface Windows {
  perfect: number;
  good: number;
  ok: number;
}

/** The windows of the first stage, and of a session given none. */
export const WINDOWS: Windows = { perfect: 70, good: 140, ok: 220 };

/** Windows that narrow with each stage of the skills map, on the way to Grade 1. */
const STAGE_WINDOWS: Windows[] = [WINDOWS, { perfect: 60, good: 120, ok: 190 }, { perfect: 50, good: 105, ok: 160 }, { perfect: 45, good: 90, ok: 135 }];

/** The timing windows for a stage of the skills map (1 to 4), which is also a library song's level. */
export function windowsFor(stage: number): Windows {
  return STAGE_WINDOWS[Math.max(0, Math.min(STAGE_WINDOWS.length - 1, Math.round(stage) - 1))];
}

export interface SessionConfig {
  mode: Mode;
  hands: HandChoice;
  /** Multiplier on the score's tempo. */
  tempo: number;
  loop: Loop | null;
  /** The app plays the notes you are not practising. */
  accompany: boolean;
  /** Count one bar in before play mode starts. */
  countIn: boolean;
  /** Input latency subtracted when judging timing in play mode. */
  latencyMs: number;
  /** How long after a press an input in use reports it: play mode keeps each note open this much longer before it counts as missed. */
  inputDelayMs: number;
  /** How strictly play mode judges timing. */
  windows: Windows;
  /** What the screen shows besides the sheet. */
  guide: Guide;
}

export const DEFAULT_CONFIG: SessionConfig = {
  mode: 'wait',
  hands: 'both',
  tempo: 1,
  loop: null,
  accompany: true,
  countIn: true,
  latencyMs: 0,
  inputDelayMs: 0,
  windows: WINDOWS,
  guide: 'notes',
};

/** The setup a piece is meant to be played with. A run with an easier one earns fewer stars. */
export interface Goal {
  mode: Mode;
  hands: HandChoice;
  tempo: number;
  /** The most help the piece is meant to be played with; left out, any. */
  guide?: Guide;
}

/** A library song's goal: in time, with both hands, at full tempo, without the falling notes. */
export const SONG_GOAL: Goal = { mode: 'play', hands: 'both', tempo: 1, guide: 'lights' };

/** What a run was played with, set against a goal. */
export interface RunSetup extends Goal {
  /** Most of the credited notes were played on the computer keys or a touchscreen, not on a piano. */
  onScreen?: boolean;
}

/**
 * What kept a run from more stars: notes played on screen instead of a piano, Wait mode
 * instead of Play mode, more help than the goal's, a slower tempo, or not all of the hands.
 */
export type StarCap = 'input' | 'mode' | 'guide' | 'tempo' | 'hands';

export type JudgementKind = 'hit' | 'perfect' | 'good' | 'ok' | 'wrong' | 'miss';

export interface Judgement {
  kind: JudgementKind;
  midi: number;
  noteId?: number;
  /** Positive when late. Play mode only. */
  offsetMs?: number;
}

export interface Stats {
  hit: number;
  missed: number;
  wrong: number;
  perfect: number;
  good: number;
  ok: number;
  offsetSum: number;
}

/** A key played during a run, timed in milliseconds of the run with its pauses left out. */
export interface TakeNote {
  midi: number;
  velocity: number;
  at: number;
  end: number;
}

/** The most keys a take keeps, so a run left going doesn't grow without end. */
const TAKE_MAX = 5000;

export interface RunResult {
  mode: Mode;
  hands: HandChoice;
  tempo: number;
  total: number;
  hit: number;
  missed: number;
  wrong: number;
  perfect: number;
  good: number;
  ok: number;
  accuracy: number;
  /** Mean signed timing offset in ms (play mode). */
  meanOffsetMs: number;
  /** Each note played in time, in score order (play mode). */
  timing: NoteTiming[];
  stars: number;
  /** Why the run earned fewer stars than its accuracy alone would. */
  capped: StarCap | null;
  /** The timing windows the run was judged by. */
  windows: Windows;
  /** The most help shown during the run. */
  guide: Guide;
  /** Where most of the credited notes were played: on a piano (MIDI or the microphone) or on screen (the computer keys or a touchscreen); null when not known. */
  input: 'piano' | 'screen' | null;
  /** Dynamics and touch, judged from a MIDI keyboard; null when no note came from one. */
  touch: TouchResult | null;
  /** Whether the piece marks dynamics or touch at all. */
  touchMarks: boolean;
  /** What was played on MIDI, the computer keys or the screen, to listen back to. */
  take: TakeNote[];
  /** The run covered the whole piece without seeking or looping. */
  complete: boolean;
  seconds: number;
}

export interface NoteTiming {
  id: number;
  /** Positive when late. */
  offsetMs: number;
}

export interface Step {
  time: number;
  ids: number[];
}

const EPS = 1e-6;
const MAX_FRAME_MS = 100;

function emptyStats(): Stats {
  return { hit: 0, missed: 0, wrong: 0, perfect: 0, good: 0, ok: 0, offsetSum: 0 };
}

export function starsFor(accuracy: number): number {
  if (accuracy >= 0.95) return 3;
  if (accuracy >= 0.85) return 2;
  if (accuracy >= 0.65) return 1;
  return 0;
}

/**
 * The most stars a run can earn against a goal, and the first reason for the lowest cap.
 * Notes played on screen earn one; Wait mode, where the goal is Play mode, earns one; each
 * step of help beyond the goal's (lit keys, then falling notes) costs a star; a slower tempo
 * earns two (one below three quarters of the goal's); playing fewer of the goal's hands earns two.
 */
export function starCap(run: RunSetup, goal: Goal, handCount: number): { max: number; reason: StarCap | null } {
  const caps: [number, StarCap][] = [];
  if (run.onScreen) caps.push([1, 'input']);
  if (goal.mode === 'play' && run.mode !== 'play') caps.push([1, 'mode']);
  if (goal.guide && run.guide && HELP[run.guide] > HELP[goal.guide]) caps.push([3 - (HELP[run.guide] - HELP[goal.guide]), 'guide']);
  if (run.tempo < goal.tempo - EPS) caps.push([run.tempo >= 0.75 * goal.tempo - EPS ? 2 : 1, 'tempo']);
  if (handCount > 1 && run.hands !== 'both' && run.hands !== goal.hands) caps.push([2, 'hands']);
  let best: { max: number; reason: StarCap | null } = { max: 3, reason: null };
  for (const [max, reason] of caps) if (max < best.max) best = { max, reason };
  return best;
}

export function accuracyOf(mode: Mode, s: Stats): number {
  if (mode === 'wait') {
    const n = s.hit + s.wrong;
    return n === 0 ? 0 : s.hit / n;
  }
  const total = s.hit + s.missed;
  if (total === 0) return 0;
  const points = s.perfect + s.good * 0.85 + s.ok * 0.6;
  return Math.max(0, Math.min(1, points / (total + s.wrong * 0.5)));
}

/** Beat length of a metronome click for a time signature. */
export function clickUnit(time: [number, number]): number {
  const [num, den] = time;
  if (den === 8) return num % 3 === 0 && num > 3 ? 1.5 : 0.5;
  return 4 / den;
}

type Listener = (j: Judgement) => void;
type FinishListener = (r: RunResult) => void;
type PassListener = (pass: number, accuracy: number) => void;

export class PracticeSession {
  readonly score: Score;
  config: SessionConfig;
  /** The setup stars are counted against; null counts accuracy alone. */
  goal: Goal | null;

  pos = 0;
  playing = false;
  finished = false;
  /** Beats of count-in still to go before the transport moves. */
  countInLeft = 0;
  countInTotal = 0;

  status: Uint8Array;
  isUser: boolean[] = [];
  /** Lowest and highest key of the player's notes; null when they have none. */
  userRange: [number, number] | null = null;
  steps: Step[] = [];
  stepIdx = 0;
  readonly stepHit = new Set<number>();

  stats: Stats = emptyStats();
  runStart = 0;
  runIntact = true;
  passes = 0;
  lastPassAccuracy: number | null = null;

  private clock = 0;
  private runSeconds = 0;
  private timing: NoteTiming[] = [];
  /** The most help shown since the run began. */
  private runGuide: Guide;
  /** Credited notes of this run played on a piano and on screen. */
  private played = { piano: 0, screen: 0 };
  /** How each credited note was played on a MIDI keyboard, and which note each held key was credited to. */
  private touch = new Map<number, Touch>();
  private held = new Map<number, number>();
  private take: TakeNote[] = [];
  private takeHeld = new Map<number, TakeNote>();
  private missCursor = 0;
  private judgeListeners = new Set<Listener>();
  private finishListeners = new Set<FinishListener>();
  private passListeners = new Set<PassListener>();

  private readonly maxDur: number;

  constructor(score: Score, config: Partial<SessionConfig> = {}, goal: Goal | null = null) {
    this.score = score;
    this.goal = goal;
    this.maxDur = Math.max(0, ...score.notes.map((n) => n.dur));
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.runGuide = this.config.guide;
    this.status = new Uint8Array(score.notes.length);
    this.classify();
  }

  // Events -----------------------------------------------------------------

  onJudgement(fn: Listener): () => void {
    this.judgeListeners.add(fn);
    return () => this.judgeListeners.delete(fn);
  }

  onFinish(fn: FinishListener): () => void {
    this.finishListeners.add(fn);
    return () => this.finishListeners.delete(fn);
  }

  onPass(fn: PassListener): () => void {
    this.passListeners.add(fn);
    return () => this.passListeners.delete(fn);
  }

  private emit(j: Judgement) {
    this.judgeListeners.forEach((fn) => fn(j));
  }

  // Configuration --------------------------------------------------------------

  get beatsPerSecond(): number {
    return (this.score.bpm * this.config.tempo) / 60;
  }

  get secondsPerBeat(): number {
    return 1 / this.beatsPerSecond;
  }

  /**
   * Applies new settings. Changing mode, hands or loop starts a fresh run at the current bar.
   * More help counts against a run under way; a run not yet begun takes the guide as it is.
   */
  setConfig(patch: Partial<SessionConfig>) {
    const prev = this.config;
    this.config = { ...prev, ...patch };
    const begun = this.runSeconds > 0 || this.stats.hit + this.stats.missed + this.stats.wrong > 0;
    if (!begun || HELP[this.config.guide] > HELP[this.runGuide]) this.runGuide = this.config.guide;
    const structural =
      (patch.mode !== undefined && patch.mode !== prev.mode) ||
      (patch.hands !== undefined && patch.hands !== prev.hands) ||
      patch.loop !== undefined;
    if (structural) {
      this.classify();
      const loop = this.config.loop;
      const at = loop && (this.pos < loop.start || this.pos >= loop.end) ? loop.start : this.barStart(this.pos);
      this.seek(at);
    }
  }

  private classify() {
    const { mode, hands } = this.config;
    this.isUser = this.score.notes.map((n) => mode !== 'listen' && (hands === 'both' || n.hand === hands));
    const keys = this.score.notes.filter((n) => this.isUser[n.id]).map((n) => n.midi);
    this.userRange = keys.length ? [Math.min(...keys), Math.max(...keys)] : null;
    const steps: Step[] = [];
    for (const n of this.score.notes) {
      if (!this.isUser[n.id]) continue;
      const last = steps[steps.length - 1];
      if (last && Math.abs(last.time - n.start) < EPS) last.ids.push(n.id);
      else steps.push({ time: n.start, ids: [n.id] });
    }
    this.steps = steps;
  }

  private barStart(beat: number): number {
    let start = 0;
    for (const m of this.score.measures) {
      if (m.start <= beat + EPS) start = m.start;
      else break;
    }
    return start;
  }

  isAuto(id: number): boolean {
    return this.config.mode === 'listen' || (!this.isUser[id] && this.config.accompany);
  }

  // Transport ----------------------------------------------------------------------

  get countingIn(): boolean {
    return this.countInLeft > EPS;
  }

  /** In wait mode the transport stops at the next unplayed step. */
  holdPoint(): number {
    if (this.config.mode !== 'wait') return Infinity;
    const step = this.steps[this.stepIdx];
    return step ? step.time : Infinity;
  }

  get waiting(): boolean {
    return this.playing && this.config.mode === 'wait' && Math.abs(this.pos - this.holdPoint()) < EPS;
  }

  play(now?: number) {
    if (this.finished) this.restart();
    if (now !== undefined) this.clock = now;
    this.playing = true;
    if (this.config.mode === 'play' && this.config.countIn) {
      this.countInTotal = this.score.measureBeats;
      this.countInLeft = this.countInTotal;
    }
  }

  pause() {
    this.playing = false;
    this.countInLeft = 0;
  }

  restart() {
    this.seek(this.config.loop ? this.config.loop.start : 0);
  }

  /** Moves the transport. Starts a new run: statistics reset. */
  seek(beat: number) {
    const b = Math.max(0, Math.min(beat, this.score.length));
    this.pos = b;
    this.finished = false;
    this.countInLeft = 0;
    for (const n of this.score.notes) {
      this.status[n.id] = n.start >= b - EPS ? PENDING : this.status[n.id] === PENDING ? SKIPPED : this.status[n.id];
    }
    this.stepIdx = this.firstStepFrom(b);
    this.stepHit.clear();
    this.missCursor = this.lowerBound(b);
    this.stats = emptyStats();
    this.timing = [];
    this.runStart = b;
    this.runIntact = b < EPS && !this.config.loop;
    this.runSeconds = 0;
    this.runGuide = this.config.guide;
    this.played = { piano: 0, screen: 0 };
    this.touch.clear();
    this.held.clear();
    this.take = [];
    this.takeHeld.clear();
  }

  private firstStepFrom(beat: number): number {
    let i = 0;
    while (i < this.steps.length && this.steps[i].time < beat - EPS) i++;
    return i;
  }

  /** Advances the transport to clock time `now` (ms). */
  update(now: number) {
    const dtMs = Math.min(MAX_FRAME_MS, Math.max(0, now - this.clock));
    this.clock = now;
    if (!this.playing || this.finished) return;
    let beats = (dtMs / 1000) * this.beatsPerSecond;
    this.runSeconds += dtMs / 1000;

    if (this.countInLeft > 0) {
      const used = Math.min(this.countInLeft, beats);
      this.countInLeft -= used;
      beats -= used;
      if (this.countInLeft <= EPS) this.countInLeft = 0;
      if (beats <= 0) return;
    }

    let next = this.pos + beats;
    const hold = this.holdPoint();
    if (next > hold - EPS) next = Math.max(this.pos, hold);

    const loop = this.config.loop;
    if (loop && next >= loop.end - EPS) {
      this.pos = loop.end;
      this.judgeMisses(loop.end - EPS);
      this.completePass(loop);
      return;
    }

    // Play mode runs on a little past the end so a late final note still counts.
    const tail = this.config.mode === 'play' ? this.missLag() : 0;
    if (next >= this.score.length + tail - EPS && hold === Infinity) {
      this.pos = Math.max(this.pos, this.score.length);
      this.judgeMisses(Infinity);
      this.finish();
      return;
    }

    this.pos = next;
    if (this.config.mode === 'play') this.judgeMisses(this.pos - this.missLag());
  }

  private latencyBeats(): number {
    return (this.config.latencyMs / 1000) * this.beatsPerSecond;
  }

  /** How far behind the transport a note counts as missed: its timing window, and the time an input may take to report it. */
  private missLag(): number {
    return this.latencyBeats() + this.windowBeats(this.config.windows.ok + this.config.inputDelayMs);
  }

  private windowBeats(ms: number): number {
    return (ms / 1000) * this.beatsPerSecond;
  }

  private judgeMisses(before: number) {
    if (this.config.mode !== 'play') return;
    const notes = this.score.notes;
    while (this.missCursor < notes.length && notes[this.missCursor].start < before) {
      const n = notes[this.missCursor];
      if (this.isUser[n.id] && this.status[n.id] === PENDING) {
        this.status[n.id] = MISSED;
        this.stats.missed++;
        this.emit({ kind: 'miss', midi: n.midi, noteId: n.id });
      }
      this.missCursor++;
    }
  }

  private completePass(loop: Loop) {
    if (this.config.mode !== 'listen') {
      this.passes++;
      this.lastPassAccuracy = accuracyOf(this.config.mode, this.stats);
      const acc = this.lastPassAccuracy;
      this.passListeners.forEach((fn) => fn(this.passes, acc));
    }
    const keepPlaying = this.playing;
    this.seek(loop.start);
    this.playing = keepPlaying;
  }

  private finish() {
    this.playing = false;
    this.finished = true;
    if (this.config.mode === 'listen') return;
    const result = this.result();
    this.finishListeners.forEach((fn) => fn(result));
  }

  result(): RunResult {
    const s = this.stats;
    const accuracy = accuracyOf(this.config.mode, s);
    const earned = starsFor(accuracy);
    const { piano, screen } = this.played;
    const input = piano + screen === 0 ? null : screen > piano ? 'screen' : 'piano';
    const run: RunSetup = { ...this.config, guide: this.runGuide, onScreen: input === 'screen' };
    const cap = this.goal ? starCap(run, this.goal, this.score.hands.length) : { max: 3, reason: null };
    return {
      mode: this.config.mode,
      hands: this.config.hands,
      tempo: this.config.tempo,
      total: s.hit + s.missed,
      hit: s.hit,
      missed: s.missed,
      wrong: s.wrong,
      perfect: s.perfect,
      good: s.good,
      ok: s.ok,
      accuracy,
      meanOffsetMs: s.hit > 0 && this.config.mode === 'play' ? s.offsetSum / s.hit : 0,
      timing: this.timing.slice().sort((a, b) => a.id - b.id),
      stars: Math.min(earned, cap.max),
      capped: earned > cap.max ? cap.reason : null,
      windows: this.config.windows,
      guide: this.runGuide,
      input,
      touch: this.touch.size ? judgeTouch(this.score, this.touch, 1000 / this.beatsPerSecond) : null,
      touchMarks: hasTouchMarks(this.score),
      take: this.take.map((n) => ({ ...n, end: Math.min(n.end, this.runSeconds * 1000) })),
      complete: this.runIntact && this.runStart < EPS,
      seconds: this.runSeconds,
    };
  }

  // Input ------------------------------------------------------------------------

  /**
   * Judges a key press at clock time `now` from an input `source`, which the result uses to
   * tell a piano from the screen. Returns null when the press is not judged (listen mode,
   * paused, count-in).
   */
  noteOn(midi: number, now?: number, source?: Source, velocity?: number): Judgement | null {
    const mode = this.config.mode;
    if (mode === 'listen' || this.finished) return null;
    if (mode !== 'wait' && (!this.playing || this.countingIn)) return null;
    const j = mode === 'wait' ? this.waitNoteOn(midi) : this.playNoteOn(midi, this.posAt(now) - this.latencyBeats());
    if (j?.noteId !== undefined && source) this.played[source === 'midi' || source === 'mic' ? 'piano' : 'screen']++;
    // Only a MIDI keyboard reports how hard a key went down and when it came up.
    if (j?.noteId !== undefined && source === 'midi' && velocity !== undefined) {
      this.touch.set(j.noteId, { velocity, down: now ?? 0 });
      this.held.set(midi, j.noteId);
    }
    // The take keeps every key of the run, right or wrong; the microphone's sound is recorded instead.
    if ((this.playing || j?.noteId !== undefined) && source !== 'mic' && this.take.length < TAKE_MAX) {
      const n: TakeNote = { midi, velocity: velocity ?? 0.75, at: this.runMs(now), end: Infinity };
      this.closeTake(midi, n.at);
      this.take.push(n);
      this.takeHeld.set(midi, n);
    }
    return j;
  }

  /** Run time in ms at clock time `now`. */
  private runMs(now?: number): number {
    const ahead = now !== undefined && this.playing ? Math.min(MAX_FRAME_MS, Math.max(-500, now - this.clock)) : 0;
    return Math.max(0, this.runSeconds * 1000 + ahead);
  }

  private closeTake(midi: number, at: number) {
    const n = this.takeHeld.get(midi);
    if (!n) return;
    n.end = Math.max(n.at, at);
    this.takeHeld.delete(midi);
  }

  /** A key coming up at clock time `now`, for judging staccato and legato. */
  noteOff(midi: number, now: number) {
    this.closeTake(midi, this.runMs(now));
    const id = this.held.get(midi);
    if (id === undefined) return;
    this.held.delete(midi);
    const t = this.touch.get(id);
    if (t) t.up = now;
  }

  /** Transport position at clock time `now`, which may lie a little in the past (a detector's delay). */
  private posAt(now?: number): number {
    if (now === undefined || !this.playing) return this.pos;
    const dt = Math.min(MAX_FRAME_MS, Math.max(-500, now - this.clock));
    return this.pos + (dt / 1000) * this.beatsPerSecond;
  }

  private waitNoteOn(midi: number): Judgement | null {
    const step = this.steps[this.stepIdx];
    if (!step) return null;
    const matches = step.ids.filter((id) => this.score.notes[id].midi === midi && !this.stepHit.has(id));
    if (matches.length === 0) {
      if (step.ids.some((id) => this.score.notes[id].midi === midi)) return null;
      this.stats.wrong++;
      const j: Judgement = { kind: 'wrong', midi };
      this.emit(j);
      return j;
    }
    for (const id of matches) {
      this.stepHit.add(id);
      this.status[id] = HIT;
      this.stats.hit++;
    }
    const j: Judgement = { kind: 'hit', midi, noteId: matches[0] };
    if (this.stepHit.size === step.ids.length) {
      if (this.pos < step.time) this.pos = step.time;
      this.stepIdx++;
      this.stepHit.clear();
      if (!this.playing) this.playing = true;
    }
    this.emit(j);
    return j;
  }

  /** Whether a press of `midi` at clock time `now` would be credited to a note. Changes nothing. */
  wouldCredit(midi: number, now?: number): boolean {
    const mode = this.config.mode;
    if (mode === 'listen' || this.finished) return false;
    if (mode === 'wait') {
      const step = this.steps[this.stepIdx];
      return !!step && step.ids.some((id) => this.score.notes[id].midi === midi && !this.stepHit.has(id));
    }
    if (!this.playing || this.countingIn) return false;
    return this.pendingMatch(midi, this.posAt(now) - this.latencyBeats()) !== null;
  }

  /** The player's pending note of `midi` nearest to beat `at`, within the widest timing window. */
  private pendingMatch(midi: number, at: number): ScoreNote | null {
    const notes = this.score.notes;
    const win = this.windowBeats(this.config.windows.ok);
    let best: ScoreNote | null = null;
    let bestDelta = Infinity;
    for (let i = this.lowerBound(at - win); i < notes.length && notes[i].start <= at + win; i++) {
      const n = notes[i];
      if (n.midi !== midi || !this.isUser[n.id] || this.status[n.id] !== PENDING) continue;
      const delta = Math.abs(n.start - at);
      if (delta < bestDelta) {
        best = n;
        bestDelta = delta;
      }
    }
    return best;
  }

  private playNoteOn(midi: number, at: number): Judgement {
    const best = this.pendingMatch(midi, at);
    if (!best) {
      this.stats.wrong++;
      const j: Judgement = { kind: 'wrong', midi };
      this.emit(j);
      return j;
    }
    const offsetMs = ((at - best.start) / this.beatsPerSecond) * 1000;
    const abs = Math.abs(offsetMs);
    const { perfect, good } = this.config.windows;
    const kind: JudgementKind = abs <= perfect ? 'perfect' : abs <= good ? 'good' : 'ok';
    // One key plays the same note written in both hands, as where contrary motion starts.
    const unison = this.score.notes.filter(
      (n) => n.midi === midi && this.isUser[n.id] && this.status[n.id] === PENDING && Math.abs(n.start - best.start) < EPS,
    );
    for (const n of unison) {
      this.status[n.id] = HIT;
      this.stats.hit++;
      this.stats[kind]++;
      this.stats.offsetSum += offsetMs;
      this.timing.push({ id: n.id, offsetMs });
    }
    const j: Judgement = { kind, midi, noteId: best.id, offsetMs };
    this.emit(j);
    return j;
  }

  // Queries for views and audio ------------------------------------------------------

  currentStep(): Step | null {
    return this.config.mode === 'wait' ? (this.steps[this.stepIdx] ?? null) : null;
  }

  /** Index of the first note starting at or after `beat`. */
  lowerBound(beat: number): number {
    const notes = this.score.notes;
    let lo = 0;
    let hi = notes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (notes[mid].start < beat - EPS) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Notes sounding at `beat` (start <= beat < end). */
  notesAt(beat: number, filter?: (n: ScoreNote) => boolean): ScoreNote[] {
    const out: ScoreNote[] = [];
    const notes = this.score.notes;
    for (let i = this.lowerBound(beat - this.maxDur); i < notes.length; i++) {
      const n = notes[i];
      if (n.start > beat + EPS) break;
      if (n.start + n.dur > beat + EPS && (!filter || filter(n))) out.push(n);
    }
    return out;
  }

  /** Notes the app should play with onsets in [from, to). */
  autoNotesIn(from: number, to: number): ScoreNote[] {
    const out: ScoreNote[] = [];
    if (to <= from) return out;
    const notes = this.score.notes;
    for (let i = this.lowerBound(from); i < notes.length; i++) {
      const n = notes[i];
      if (n.start >= to - EPS) break;
      if (this.isAuto(n.id)) out.push(n);
    }
    return out;
  }
}
