// Rhythm drills on one key of the piano: read a rhythm and play it with the clicks, or hear
// one and play it back.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RhythmLevel } from '../../content/drills';
import { playSounds } from '../../lib/audio/sounds';
import { input } from '../../lib/input/hub';
import { mic } from '../../lib/input/mic';
import { barBeats, onsetsOf, rhythm, rhythmSong, rhythmSounds, rng } from '../../lib/music/generate';
import { STRETCH, judgeTaps, type TapResult } from '../../lib/practice/rhythm';
import { WINDOWS, type Windows } from '../../lib/practice/session';
import { store } from '../../lib/store';
import { Keyboard } from '../Keyboard';
import { StaticSheet } from '../StaticSheet';
import { DrillSummary, useDrillSet, type DrillProps } from './set';

type Phase = 'ready' | 'listen' | 'tap' | 'judged';

interface Props extends DrillProps {
  level: RhythmLevel;
  /** Hear the rhythm and play it back, rather than read it. */
  echo: boolean;
  windows?: Windows;
}

/** The key to play on. The microphone counts it, and any other key it is sure of. */
const KEY = 60;
const MARKED = new Map([[KEY, 'R' as const]]);
const HEARD = new Map([[KEY, 'good' as const]]);

function verdict(r: TapResult, echo: boolean): string {
  const n = r.offsets.length;
  const hit = n - r.missed;
  if (echo && r.stretch > STRETCH[1]) return 'The right rhythm, but much slower than you heard it.';
  if (echo && r.stretch < STRETCH[0]) return 'The right rhythm, but much faster than you heard it.';
  const parts = [hit === n ? `All ${n} notes in time.` : `${hit} of ${n} notes in time.`];
  if (echo && r.stretch > 1.1) parts.push('You slowed down a little.');
  if (echo && r.stretch < 0.9) parts.push('You sped up a little.');
  if (r.extra) parts.push(r.extra === 1 ? 'One note too many.' : `${r.extra} notes too many.`);
  return parts.join(' ');
}

export function TapTest({ level, echo, count = 4, windows = WINDOWS, onDone, outcome, once }: Props) {
  const set = useDrillSet(count, onDone);
  const bars = useMemo(() => rhythm(level.spec, rng(set.seed + set.at)), [level, set.seed, set.at]);
  const onsets = useMemo(() => onsetsOf(bars), [bars]);
  const def = useMemo(() => rhythmSong(bars, level.spec.time, level.bpm), [bars, level]);
  const bar = barBeats(level.spec.time);
  const length = bar * level.spec.bars;

  const [phase, setPhase] = useState<Phase>('ready');
  const [result, setResult] = useState<TapResult | null>(null);
  /** The beat of the count-in, or 0 outside it. */
  const [beat, setBeat] = useState(0);
  const [heard, setHeard] = useState(false);
  const taps = useRef<number[]>([]);
  const run = useRef({ start: 0, msPerBeat: 0, anchored: false });
  const timer = useRef(0);
  const beats = useRef<number[]>([]);
  const flash = useRef(0);
  const live = useRef({ phase, judge: () => {}, tap: (_t: number) => {} });

  const judge = () => {
    window.clearTimeout(timer.current);
    const { start, msPerBeat, anchored } = run.current;
    const times = anchored ? taps.current.map((t) => t - start).filter((t) => t > -windows.ok) : taps.current;
    const r = judgeTaps(onsets, times, msPerBeat, windows, anchored);
    setResult(r);
    setPhase('judged');
    set.record(r.accuracy);
  };
  const tap = (time: number) => {
    if (live.current.phase !== 'tap') return;
    taps.current.push(time - store.settings.latencyMs);
    setHeard(true);
    window.clearTimeout(flash.current);
    flash.current = window.setTimeout(() => setHeard(false), 200);
    // Played back from memory, the rhythm ends when the notes stop.
    if (!run.current.anchored) {
      window.clearTimeout(timer.current);
      const longest = Math.max(1, ...onsets.slice(1).map((b, i) => b - onsets[i]));
      timer.current = window.setTimeout(() => live.current.judge(), 1.3 * longest * run.current.msPerBeat + 600);
    }
  };
  live.current = { phase, judge, tap };

  useEffect(() => {
    mic.setExpected([KEY]);
    const off = input.subscribe((e) => {
      if (e.on && (e.source !== 'mic' || e.midi === KEY || e.sure)) live.current.tap(e.time);
    });
    return () => {
      off();
      mic.setExpected([]);
      for (const t of [timer.current, flash.current, ...beats.current]) window.clearTimeout(t);
    };
  }, []);

  /** Shows the bar of clicks as it counts up to `at`. */
  const countUp = (at: number, msPerBeat: number) => {
    beats.current = Array.from({ length: bar + 1 }, (_, i) => window.setTimeout(() => setBeat(i < bar ? i + 1 : 0), at - (bar - i) * msPerBeat - performance.now()));
  };
  const start = () => {
    taps.current = [];
    setResult(null);
    for (const t of [timer.current, ...beats.current]) window.clearTimeout(t);
    if (echo) {
      const p = playSounds(rhythmSounds(bars), level.bpm, { countIn: bar, bar });
      run.current = { start: 0, msPerBeat: p.msPerBeat, anchored: false };
      countUp(p.start, p.msPerBeat);
      setPhase('listen');
      timer.current = window.setTimeout(() => setPhase('tap'), p.end - performance.now() + 150);
    } else {
      const p = playSounds([], level.bpm, { countIn: bar, pulse: length, bar });
      run.current = { start: p.start, msPerBeat: p.msPerBeat, anchored: true };
      countUp(p.start, p.msPerBeat);
      setPhase('tap');
      timer.current = window.setTimeout(() => live.current.judge(), p.end - performance.now() + windows.ok + 100);
    }
  };
  const next = () => {
    setPhase('ready');
    setResult(null);
    set.next();
  };

  if (set.finished) {
    const pct = Math.round((set.total / count) * 100);
    return (
      <DrillSummary
        stars={set.stars}
        line={`${pct}% in time over ${count} rhythms.`}
        outcome={outcome}
        once={once}
        onAgain={() => {
          setPhase('ready');
          set.again();
        }}
      />
    );
  }
  const music = !echo || phase === 'judged';
  return (
    <div className="drill beside">
      <p className="drill-q">{echo ? 'Listen to the rhythm after a bar of clicks, then play it back on middle C.' : 'After a bar of clicks, play the rhythm on middle C while the clicks go on.'}</p>
      {music && <StaticSheet def={def} marks={result?.offsets.map((o) => o !== null)} label="The rhythm" />}
      <p className={`drill-cue ${music ? '' : 'main'}`}>{beat || (phase === 'listen' ? 'Listen' : phase === 'tap' ? (echo ? 'Now play it' : 'Play') : '\u00a0')}</p>
      <Keyboard lo={48} hi={71} expected={MARKED} flash={heard ? HEARD : undefined} labels="none" className="lesson-keys" />
      <p className={`feedback ${result && result.missed === 0 ? 'good' : ''}`} aria-live="polite">
        {result ? verdict(result, echo) : '\u00a0'}
      </p>
      <div className="row">
        {phase === 'ready' && (
          <button className="btn primary" onClick={start}>
            {echo ? 'Listen' : 'Start'}
          </button>
        )}
        {phase === 'tap' && echo && (
          <button className="btn" onClick={judge}>
            Done
          </button>
        )}
        {phase === 'judged' && (
          <button className="btn primary" onClick={next}>
            Next
          </button>
        )}
        <span className="muted">
          {set.at + 1} of {count}
        </span>
      </div>
    </div>
  );
}
