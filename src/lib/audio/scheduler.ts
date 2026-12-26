// Feeds the synth and metronome slightly ahead of the transport so accompaniment
// and clicks land on time regardless of frame jitter.
import type { PracticeSession } from '../practice/session';
import { MAX_FRAME_MS, clickUnit } from '../practice/session';
import { audio } from './engine';
import { piano } from './piano';
import { LOW_TICK_HZ, TICK_HZ } from './ticks';

const LOOKAHEAD_S = 0.12;
/** A smooth rise from 0 to 1. */
const EASE = Array.from({ length: 9 }, (_, i) => (1 - Math.cos((Math.PI * i) / 8)) / 2);
const EPS = 1e-6;

/** A tick of the metronome, higher and louder on the first beat of a bar. */
export function click(when: number, accent: boolean, volume: number) {
  const ctx = audio.ctx;
  if (!ctx || volume <= 0) return;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = (ctx.sampleRate < 24000 ? LOW_TICK_HZ : TICK_HZ)[accent ? 'accent' : 'plain'];
  const g = ctx.createGain();
  // Eased in over a few milliseconds, or the start itself would sound at every pitch.
  const loud = Math.min(1, volume * (accent ? 1.6 : 1));
  g.gain.setValueCurveAtTime(EASE.map((v) => v * loud), when, 0.004);
  g.gain.exponentialRampToValueAtTime(0.0005, when + 0.09);
  osc.connect(g);
  g.connect(audio.bus);
  osc.start(when);
  osc.stop(when + 0.1);
  osc.onended = () => g.disconnect();
}

export interface SchedulerOptions {
  metronome: () => boolean;
  metronomeVolume: () => number;
}

export class Scheduler {
  private until = 0;
  private lastPos = 0;
  private countInNext = 0;
  private readonly session: PracticeSession;
  private readonly opts: SchedulerOptions;

  constructor(session: PracticeSession, opts: SchedulerOptions) {
    this.session = session;
    this.opts = opts;
    this.until = session.pos;
    this.lastPos = session.pos;
  }

  /** Call after a seek, loop change or pause. */
  reset() {
    piano.cancelScheduled();
    this.until = this.session.pos;
    this.lastPos = this.session.pos;
    this.countInNext = 0;
  }

  tick() {
    const s = this.session;
    const ctx = audio.ctx;
    if (!ctx) return;
    if (!s.playing) {
      this.until = s.pos;
      this.lastPos = s.pos;
      this.countInNext = 0;
      return;
    }
    const spb = s.secondsPerBeat;
    const look = LOOKAHEAD_S / spb;
    const now = ctx.currentTime;
    const unit = clickUnit(s.score.time);
    const vol = this.opts.metronomeVolume();

    if (s.pos < this.lastPos - EPS) {
      // Wrapped round a loop or moved back.
      piano.cancelScheduled();
      this.until = s.pos;
    }
    if (s.countingIn) {
      const elapsed = s.countInTotal - s.countInLeft;
      while (this.countInNext * unit < s.countInTotal - EPS && this.countInNext * unit < elapsed + look) {
        const when = now + (this.countInNext * unit - elapsed) * spb;
        if (when >= now - 0.01) click(Math.max(now, when), this.countInNext === 0, Math.max(vol, 0.6));
        this.countInNext++;
      }
      // Music that starts right as the count-in ends.
      if (s.countInLeft < look) {
        const horizon = s.pos + (look - s.countInLeft);
        this.schedule(this.until, horizon, now + s.countInLeft * spb, s.pos, spb, vol);
        this.until = horizon;
      }
      this.lastPos = s.pos;
      return;
    }
    this.countInNext = 0;

    // What a key played early jumped over is left out, but not what the last frame came by: the
    // first note, or the other hand's with a note that was waited for.
    this.until = Math.max(this.until, s.pos - MAX_FRAME_MS / 1000 / spb);

    const loopEnd = s.config.loop?.end ?? Infinity;
    const horizon = Math.min(s.pos + look, s.holdPoint(), loopEnd, s.score.length + EPS);
    if (horizon > this.until) {
      this.schedule(this.until, horizon, now, s.pos, spb, vol);
      this.until = horizon;
    }
    this.lastPos = s.pos;
  }

  private schedule(from: number, to: number, baseTime: number, basePos: number, spb: number, vol: number) {
    const s = this.session;
    const listen = s.config.mode === 'listen';
    for (const n of s.autoNotesIn(from, to)) {
      const when = baseTime + (n.start - basePos) * spb;
      // Marked dynamics, accents and staccato, so Listen mode shows how the piece should sound.
      const level = n.loud !== undefined ? n.loud * (listen ? 1 : 0.85) : listen ? 0.7 : 0.6;
      piano.playNote(n.midi, Math.min(1, level + (n.accent ? 0.12 : 0)), Math.max(audio.now, when), (n.staccato ? 0.4 : 1) * n.dur * spb);
    }
    if (!this.opts.metronome()) return;
    const unit = clickUnit(s.score.time);
    for (const m of s.score.measures) {
      if (m.start + m.length <= from - EPS) continue;
      if (m.start >= to - EPS) break;
      for (let b = m.start; b < m.start + m.length - EPS; b += unit) {
        if (b >= from - EPS && b < to - EPS) {
          const when = baseTime + (b - basePos) * spb;
          click(Math.max(audio.now, when), Math.abs(b - m.start) < EPS, vol);
        }
      }
    }
  }
}
